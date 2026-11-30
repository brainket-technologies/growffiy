import { prisma } from '@/database/db';
import { SCHEDULER_INTERVALS } from '../../core/constants';
import { KiteClient } from '../services/kite';
import { performKiteAutoLogin } from '../services/kiteAutoLogin';
import { StockQuote } from '../utils/preOpenFetcher';
import type { WsLiveFeed } from './wsLiveFeed';
import { getTickSizeAndRound } from '../utils/tickSizeUtil';
import { concurrentMap } from '../../core/helpers';
import { logSystemEvent } from '../services/auditLogger';
import { getLatestOrderState } from '../utils/kiteHelper';
import { masterDataCache } from './algo/masterDataCache';

export function to24HourHHmm(timeStr?: string | null): string {
  if (!timeStr) return '';
  const isPM = timeStr.toUpperCase().includes('PM');
  const isAM = timeStr.toUpperCase().includes('AM');
  const match = timeStr.match(/(\d{1,2}):(\d{2})/);
  if (!match) return timeStr.slice(0, 5);
  let h = parseInt(match[1], 10);
  const m = match[2];
  if (isPM && h < 12) h += 12;
  if (isAM && h === 12) h = 0;
  return `${h.toString().padStart(2, '0')}:${m}`;
}

export interface EngineAccess {
  todayTokenRefreshed: Set<string>;
  getAlgoSetting(key: string, defaultValue: string): Promise<string>;
  getPreOpenStocks(forceFetch?: boolean): Promise<StockQuote[]>;
  preSelectAllClients(strategyId?: string, targetSlotTime?: string): Promise<void>;
  executePreOpenTrades(adminId: string, mockStocks?: StockQuote[], strategyId?: string, legIndex?: number, dualLegGroupId?: string | null): Promise<void>;
}

export class TradingScheduler {
  static readonly BATCH_CONCURRENCY = 5;
  static readonly TRADE_MONITOR_CONCURRENCY = 10;
  private isMonitoringRunning = false;
  private lastOhlcSnapshot: Map<string, string> = new Map();
  private lastMarketWatchSnapshot: Map<string, string> = new Map();
  private livePriceCache: Map<string, { price: number; timestamp: number }> = new Map();

  constructor(
    private engine: EngineAccess,
    private wsLive: WsLiveFeed
  ) {}

  async getLiveStockPrice(client: any, exchange: string, symbol: string): Promise<number> {
    // 1. Try WebSocket live tick first
    const stock = this.wsLive.stocksState?.find((s: any) => s.symbol === symbol);
    if (stock && stock.ltp > 0) {
      this.livePriceCache.set(symbol, { price: stock.ltp, timestamp: Date.now() });
      return stock.ltp;
    }

    // 2. Check recent cache (within 3 seconds to avoid duplicate REST API calls across clients)
    const cached = this.livePriceCache.get(symbol);
    if (cached && (Date.now() - cached.timestamp < 3000) && cached.price > 0) {
      return cached.price;
    }

    // 3. Fallback to Kite REST API quote
    if (client?.zerodhaApiKey && client?.accessToken) {
      try {
        const qRes = await KiteClient.getQuotes(
          client.zerodhaApiKey,
          client.accessToken,
          [`${exchange}:${symbol}`],
          (client.proxyUrl || client.dedicatedIp)
        );
        const quote = qRes?.data?.[`${exchange}:${symbol}`];
        if (quote?.last_price && Number(quote.last_price) > 0) {
          const livePrice = Number(quote.last_price);
          this.livePriceCache.set(symbol, { price: livePrice, timestamp: Date.now() });
          if (stock) {
            stock.ltp = livePrice;
          }
          return livePrice;
        }
      } catch (e) {
        console.warn(`AlgoEngine Monitor: Failed to fetch live quote fallback for ${symbol}:`, e);
      }
    }

    const wsLtp = this.wsLive.getStockLtp(symbol);
    return wsLtp > 0 ? wsLtp : (cached?.price || 0);
  }

  startDailyPreOpenStrategyScheduler() {
    console.log('AlgoEngine: Initialized Daily Pre-Open Strategy Execution Scheduler (per-strategy timing)');

    if ((global as any).preOpenStrategyInterval) {
      clearInterval((global as any).preOpenStrategyInterval);
    }

    let lastFetchedDate = '';
    const lastPreSelectByStrategy: Map<string, string> = new Map();
    const lastEntryByStrategy: Map<string, string> = new Map();
    const knownPreSelectTime: Map<string, string> = new Map();
    const knownEntryTime: Map<string, string> = new Map();
    const lastPreWarmByStrategy: Map<string, string> = new Map();
    const dailyDualLegGroupId: Map<string, string> = new Map();
    let cachedFetchTime = '09:08';

    const checkAndExecute = async () => {
      try {
        const istDateStr = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
        const istDate = new Date(istDateStr);
        const hours = istDate.getHours();
        const minutes = istDate.getMinutes();
        const currentDateKey = istDate.toLocaleDateString();
        const currentTimeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

        // Market hours guard: 07:00-16:00 IST ke bahar zero DB/logs
        if (hours < 7 || hours >= 16) return;

        const todayStr = istDate.toLocaleDateString('en-CA');
        const dayName = istDate.toLocaleDateString('en-US', { weekday: 'short' });
        const tradingDaysStr = await this.engine.getAlgoSetting('trading_days', '["Mon","Tue","Wed","Thu","Fri"]');
        const specialDaysStr = await this.engine.getAlgoSetting('special_market_days', '[]');
        const holidaysStr = await this.engine.getAlgoSetting('market_holidays', '[]');

        let tradingDays: string[], specialDays: any[], holidays: any[];
        try { tradingDays = JSON.parse(tradingDaysStr); } catch { tradingDays = ['Mon','Tue','Wed','Thu','Fri']; }
        try { specialDays = JSON.parse(specialDaysStr); } catch { specialDays = []; }
        try { holidays = JSON.parse(holidaysStr); } catch { holidays = []; }

        const isHoliday = Array.isArray(holidays) ? holidays.find(h => h.date === todayStr) : null;
        if (isHoliday) {
          return;
        }
        const isSpecialDay = Array.isArray(specialDays) ? specialDays.find(s => s.date === todayStr) : null;
        if (!tradingDays.includes(dayName) && !isSpecialDay) {
          return;
        }

        // Check for OHLC snapshots at specific times
        const targetOhlcTimes = ['09:16', '09:20', '09:30', '09:45', '10:00', '12:00'];
        if (targetOhlcTimes.includes(currentTimeStr) && this.lastOhlcSnapshot.get(currentTimeStr) !== currentDateKey) {
          this.lastOhlcSnapshot.set(currentTimeStr, currentDateKey);
          this.recordOhlcSnapshot(currentTimeStr, currentDateKey).catch(err => {
            console.error('Error recording OHLC snapshot in scheduler thread:', err);
          });
        }

        // Check for Market Watch snapshots at specific times (same 4 slots)
        if (targetOhlcTimes.includes(currentTimeStr) && this.lastMarketWatchSnapshot.get(currentTimeStr) !== currentDateKey) {
          this.lastMarketWatchSnapshot.set(currentTimeStr, currentDateKey);
          this.recordMarketWatchSnapshot(currentTimeStr)
            .then(async () => {
              // Auto-trigger candidate selection for all Nifty Market strategies that use this slot
              try {
                if (this.engine?.preSelectAllClients) {
                  console.log(`AlgoEngine Scheduler: Auto-selecting Nifty Market candidates for slot ${currentTimeStr}...`);
                  await this.engine.preSelectAllClients(undefined, currentTimeStr);
                }
              } catch (autoErr) {
                console.error(`AlgoEngine Scheduler: Error auto-selecting Nifty Market candidates for ${currentTimeStr}:`, autoErr);
              }
            })
            .catch(err => {
              console.error('Error recording Market Watch snapshot in scheduler thread:', err);
            });
        }

        cachedFetchTime = await this.engine.getAlgoSetting('algo_preopen_fetch_time', '09:08');

        if (currentTimeStr === cachedFetchTime && lastFetchedDate !== currentDateKey) {
          console.log(`AlgoEngine Scheduler: Pre-open fetch time ${cachedFetchTime} reached. Fetching fresh NSE pre-open data...`);
          lastFetchedDate = currentDateKey;
          dailyDualLegGroupId.clear();
          await this.engine.getPreOpenStocks(true);
        }

        const autoTradeEnabled = await this.engine.getAlgoSetting('auto_trade_enabled', 'true');
        if (autoTradeEnabled !== 'true') return;

        const strategies = await prisma.strategy.findMany({ where: { status: 'active' } });

        const preSelectTasks: (() => Promise<void>)[] = [];
        const entryTasks: (() => Promise<void>)[] = [];
        let adminId = 'system-scheduler';

        for (const strategy of strategies) {
          if (!strategy.configJson) continue;

          let config: any;
          try { config = JSON.parse(strategy.configJson); } catch { continue; }

          const preSelectTimeFull = config.basicInfo?.preSelectTime || null;
          const preSelectTime = preSelectTimeFull ? to24HourHHmm(preSelectTimeFull) : null;
          const preSelectSeconds = preSelectTimeFull && preSelectTimeFull.includes(':') && preSelectTimeFull.split(':').length > 2 ? parseInt(preSelectTimeFull.split(':')[2]) || 0 : 0;

          const entryTimeFull = config.basicInfo?.entryTime || null;
          const entryTime = entryTimeFull ? to24HourHHmm(entryTimeFull) : null;
          const entrySeconds = entryTimeFull && entryTimeFull.includes(':') && entryTimeFull.split(':').length > 2 ? parseInt(entryTimeFull.split(':')[2]) || 0 : 0;

          if (preSelectTime) {
            const prevTime = knownPreSelectTime.get(strategy.id);
            if (prevTime !== undefined && prevTime !== preSelectTime) {
              console.log(`AlgoEngine Scheduler: Pre-select time changed for "${strategy.name}" ${prevTime} -> ${preSelectTime}. Resetting trigger.`);
              lastPreSelectByStrategy.delete(strategy.id);
            }
            knownPreSelectTime.set(strategy.id, preSelectTime);
          }

          if (entryTime) {
            const prevTime = knownEntryTime.get(strategy.id);
            if (prevTime !== undefined && prevTime !== entryTime) {
              console.log(`AlgoEngine Scheduler: Entry time changed for "${strategy.name}" ${prevTime} -> ${entryTime}. Resetting trigger.`);
              lastEntryByStrategy.delete(strategy.id);
            }
            knownEntryTime.set(strategy.id, entryTime);
          }

          if (preSelectTime && currentTimeStr >= preSelectTime && lastPreSelectByStrategy.get(strategy.id) !== currentDateKey) {
            const nowSec = new Date().getSeconds();
            const waitSec = Math.max(0, preSelectSeconds - nowSec);
            console.log(`AlgoEngine Scheduler: Pre-select time ${preSelectTimeFull} reached for strategy "${strategy.name}". (Waiting ${waitSec}s)`);
            lastPreSelectByStrategy.set(strategy.id, currentDateKey);
            if (waitSec > 0) {
              preSelectTasks.push(async () => {
                await new Promise(resolve => setTimeout(resolve, waitSec * 1000));
                await this.engine.preSelectAllClients(strategy.id);
              });
            } else {
              preSelectTasks.push(() => this.engine.preSelectAllClients(strategy.id));
            }
          }

          // Check if strategy has per-leg entry times
          const legs = config.legs || [];
          const enabledLegs = legs.filter((l: any) => l.enabled);
          const hasPerLegEntryTimes = enabledLegs.some((l: any) => !!l.entryTime);

          // Top-level entry execution: Only for strategies WITHOUT per-leg entry times (avoids duplicate execution)
          if (entryTime && !hasPerLegEntryTimes) {
            const [eH, eM] = entryTime.split(':').map(Number);
            const entryMin = eH * 60 + eM;
            const curMin = hours * 60 + minutes;
            const entryDebug = `[${strategy.name}] now=${currentTimeStr} entry=${entryTime} cmp=${currentTimeStr >= entryTime ? 'Y' : 'N'} lastEntry=${lastEntryByStrategy.get(strategy.id) || '-'} today=${currentDateKey}`;

            // Dynamic T-Minus Pre-Warming: Pre-cache live margins 1 min before entry time
            if (entryMin - curMin <= 1 && entryMin >= curMin && lastPreWarmByStrategy.get(strategy.id) !== currentDateKey) {
              lastPreWarmByStrategy.set(strategy.id, currentDateKey);
              console.log(`AlgoEngine Scheduler: T-Minus Pre-warming live margins for strategy "${strategy.name}"...`);
              masterDataCache.preWarmStrategyMargins(strategy.id).catch(err => {
                console.warn(`AlgoEngine Scheduler: Pre-warm margins error for "${strategy.name}":`, err);
              });
            }

            if (curMin >= entryMin && curMin <= entryMin + 15 && lastEntryByStrategy.get(strategy.id) !== currentDateKey) {
              const todayStart = new Date();
              todayStart.setHours(0, 0, 0, 0);
              const existingTrade = await prisma.trade.findFirst({
                where: { strategyId: strategy.id, createdAt: { gte: todayStart } }
              });
              if (existingTrade) {
                lastEntryByStrategy.set(strategy.id, currentDateKey);
                console.log(`AlgoEngine Scheduler: Trades exist today for "${strategy.name}". Skipping re-entry.`);
                continue;
              }
              const nowSec = new Date().getSeconds();
              const waitSec = Math.max(0, entrySeconds - nowSec);
              console.log(`AlgoEngine Scheduler: Entry time ${entryTimeFull} reached for "${strategy.name}". Triggering in ${waitSec}s. (${entryDebug})`);
              lastEntryByStrategy.set(strategy.id, currentDateKey);

              if (!adminId || adminId === 'system-scheduler') {
                const firstAdmin = await prisma.user.findFirst({ where: { role: 'admin' } });
                if (firstAdmin) adminId = firstAdmin.id;
              }

              if (waitSec > 0) {
                entryTasks.push(async () => {
                  await new Promise(resolve => setTimeout(resolve, waitSec * 1000));
                  await this.engine.executePreOpenTrades(adminId, undefined, strategy.id);
                });
              } else {
                entryTasks.push(() => this.engine.executePreOpenTrades(adminId, undefined, strategy.id));
              }
            } else {
              // Only log skip when within 5 minutes of entry time to reduce log noise
              if (entryTime) {
                const [eH, eM] = entryTime.split(':').map(Number);
                const entryMinutes = eH * 60 + eM;
                const currentMinutes = hours * 60 + minutes;
                if (entryMinutes - currentMinutes <= 15) {
                  console.log(`AlgoEngine Scheduler: Entry skip for "${strategy.name}" (${entryDebug})`);
                }
              }
            }
          }

          // --- Dual Leg: Check per-leg entry times ---
          if (legs.length > 0) {
            let strategyGroupId = dailyDualLegGroupId.get(strategy.id);
            if (enabledLegs.length > 1 && !strategyGroupId) {
              strategyGroupId = crypto.randomUUID();
              dailyDualLegGroupId.set(strategy.id, strategyGroupId);
            }
            for (let li = 0; li < legs.length; li++) {
              const leg = legs[li];
              if (!leg.enabled) continue;
              const legEntryTimeFull = leg.entryTime || null;
              if (!legEntryTimeFull) continue;
              const legEntryTime = to24HourHHmm(legEntryTimeFull);
              const legEntrySeconds = legEntryTimeFull.includes(':') && legEntryTimeFull.split(':').length > 2 ? parseInt(legEntryTimeFull.split(':')[2]) || 0 : 0;
              const legKey = `leg_${li}_${strategy.id}`;

              const prevTime = knownEntryTime.get(legKey);
              if (prevTime !== undefined && prevTime !== legEntryTime) {
                console.log(`AlgoEngine Scheduler: Entry time changed for "${strategy.name}" Leg ${li + 1} ${prevTime} -> ${legEntryTime}. Resetting trigger.`);
                lastEntryByStrategy.delete(legKey);
              }
              knownEntryTime.set(legKey, legEntryTime);

              const [legH, legM] = legEntryTime.split(':').map(Number);
              const legMin = legH * 60 + legM;
              const curMinLeg = hours * 60 + minutes;
              if (curMinLeg >= legMin && curMinLeg <= legMin + 15 && lastEntryByStrategy.get(legKey) !== currentDateKey) {
                const todayStart = new Date();
                todayStart.setHours(0, 0, 0, 0);
                const existingLegTrade = await prisma.trade.findFirst({
                  where: { strategyId: strategy.id, legName: leg.name, createdAt: { gte: todayStart } }
                });
                if (existingLegTrade) {
                  lastEntryByStrategy.set(legKey, currentDateKey);
                  console.log(`AlgoEngine Scheduler: Trades exist today for "${strategy.name}" Leg ${li + 1}. Skipping re-entry.`);
                  continue;
                }
                const nowSec = new Date().getSeconds();
                const waitSec = Math.max(0, legEntrySeconds - nowSec);
                console.log(`AlgoEngine Scheduler: Leg ${li + 1} entry time ${legEntryTimeFull} reached for "${strategy.name}". Triggering in ${waitSec}s.`);
                lastEntryByStrategy.set(legKey, currentDateKey);

                if (!adminId || adminId === 'system-scheduler') {
                  const firstAdmin = await prisma.user.findFirst({ where: { role: 'admin' } });
                  if (firstAdmin) adminId = firstAdmin.id;
                }

                if (waitSec > 0) {
                  entryTasks.push(async () => {
                    await new Promise(resolve => setTimeout(resolve, waitSec * 1000));
                    await this.engine.executePreOpenTrades(adminId, undefined, strategy.id, li, strategyGroupId || null);
                  });
                } else {
                  const liCaptured = li;
                  const gId = strategyGroupId || null;
                  entryTasks.push(() => this.engine.executePreOpenTrades(adminId, undefined, strategy.id, liCaptured, gId));
                }
              } else {
                // Only log skip when within 5 minutes of entry time to reduce log noise
                const [legH, legM] = legEntryTime.split(':').map(Number);
                const legEntryMinutes = legH * 60 + legM;
                const currentMinutes = hours * 60 + minutes;
                const minutesToEntry = legEntryMinutes - currentMinutes;
                if (minutesToEntry >= 0 && minutesToEntry <= 15) {
                  console.log(`AlgoEngine Scheduler: Leg ${li + 1} skip for "${strategy.name}" (now=${currentTimeStr}, legEntry=${legEntryTime}, lastEntry=${lastEntryByStrategy.get(legKey) || '-'})`);
                }
              }
            }
          }
        }

        const STRATEGY_THROTTLE = 5;
        for (let i = 0; i < preSelectTasks.length; i += STRATEGY_THROTTLE) {
          await Promise.allSettled(preSelectTasks.slice(i, i + STRATEGY_THROTTLE).map(fn => fn()));
        }
        if (entryTasks.length > 0) {
          console.log(`AlgoEngine Scheduler: Executing ${entryTasks.length} entry tasks concurrently at target time...`);
          await Promise.allSettled(entryTasks.map(fn => fn()));
        }
      } catch (err) {
        console.error('AlgoEngine Scheduler: Error in Pre-Open Strategy cron interval execution:', err);
      }
    };

    (global as any).preOpenStrategyInterval = setInterval(checkAndExecute, SCHEDULER_INTERVALS.STRATEGY_CHECK);
  }

  startDailyTokenRefreshScheduler() {
    console.log('AlgoEngine: Initialized Daily Token Refresh Scheduler');

    if ((global as any).tokenRefreshInterval) {
      clearInterval((global as any).tokenRefreshInterval);
    }

    let lastRefreshedDate = '';
    let cachedRefreshTime = '08:00';

    const checkAndRefresh = async () => {
      try {
        if (process.env.KITE_AUTO_LOGIN_ENABLED !== 'true') return;

        cachedRefreshTime = await this.engine.getAlgoSetting('algo_token_refresh_time', '08:00');

        const istDateStr = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
        const istDate = new Date(istDateStr);
        const hours = istDate.getHours();
        const minutes = istDate.getMinutes();
        const currentDateKey = istDate.toLocaleDateString();
        const currentTimeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

        if (currentTimeStr === cachedRefreshTime && lastRefreshedDate !== currentDateKey) {
          console.log(`AlgoEngine Scheduler: Token refresh time ${cachedRefreshTime} reached. Starting daily token refresh...`);
          lastRefreshedDate = currentDateKey;

          const algoType = await prisma.productType.findUnique({ where: { name: 'Algo' } });
          if (!algoType) {
            console.log('AlgoEngine Scheduler: Algo product type not found. Skipping token refresh.');
            return;
          }

          const clients = await prisma.client.findMany({
            where: {
              tradingStatus: 'active', subscriptionStatus: 'active',
              kycStatus: 'verified',
              productTypeId: algoType.id,
              zerodhaClientId: { not: null },
              zerodhaApiKey: { not: null },
              zerodhaApiSecret: { not: null },
              zerodhaPassword: { not: null },
              zerodhaTotpSecret: { not: null },
              user: { is: { isBlocked: false, isDeleted: false } }
            },
            include: { user: true }
          });

          console.log(`AlgoEngine Scheduler: Found ${clients.length} clients to auto-login.`);

          this.engine.todayTokenRefreshed.clear();

          const CONCURRENCY = 4;
          const LOGIN_TIMEOUT = 30000;
          console.log(`AlgoEngine Scheduler: Auto-login ${clients.length} clients with concurrency ${CONCURRENCY} (using dedicated proxies/IPs)...`);
          await concurrentMap(clients, async (client) => {
            try {
              const clientAny = client as any;
              console.log(`AlgoEngine Scheduler: Auto-logging in client ${clientAny.user.name} (${client.zerodhaClientId})...`);
              const loginRes = await performKiteAutoLogin(client.id);
              if (loginRes.success) {
                this.engine.todayTokenRefreshed.add(client.id);
                console.log(`AlgoEngine Scheduler: Auto-login SUCCESS for ${clientAny.user.name}`);
              } else {
                console.warn(`AlgoEngine Scheduler: Auto-login failed for ${clientAny.user.name}: ${loginRes.error || 'Unknown error'}. Retrying in 3s...`);
                // Auto-retry once after 3 seconds
                await new Promise(r => setTimeout(r, 3000));
                const retryRes = await performKiteAutoLogin(client.id);
                if (retryRes.success) {
                  this.engine.todayTokenRefreshed.add(client.id);
                  console.log(`AlgoEngine Scheduler: Auto-login retry SUCCESS for ${clientAny.user.name}`);
                } else {
                  console.error(`AlgoEngine Scheduler: Auto-login retry FAILED for ${clientAny.user.name}: ${retryRes.error || 'Unknown error'}`);
                }
              }
            } catch (err: any) {
              const clientAny = client as any;
              console.error(`AlgoEngine Scheduler: Error auto-logging in client ${clientAny.user.name}:`, err);
            }
          }, CONCURRENCY, LOGIN_TIMEOUT);
          console.log(`AlgoEngine Scheduler: Auto-login completed for ${clients.length} clients.`);
        }
      } catch (err) {
        console.error('AlgoEngine Scheduler: Error in token refresh cron interval execution:', err);
      }
    };

    (global as any).tokenRefreshInterval = setInterval(checkAndRefresh, SCHEDULER_INTERVALS.TOKEN_REFRESH);
  }

  startDailyMasterDataCacheScheduler() {
    console.log('AlgoEngine: Initialized Daily Master Data Cache Scheduler (09:00 AM)');

    if ((global as any).masterDataCacheInterval) {
      clearInterval((global as any).masterDataCacheInterval);
    }

    let lastLoadedDate = '';
    const checkAndLoad = async () => {
      try {
        const istDateStr = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
        const istDate = new Date(istDateStr);
        const hours = istDate.getHours();
        const minutes = istDate.getMinutes();
        const currentDateKey = istDate.toLocaleDateString();
        const currentTimeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

        // Market hours guard: 07:00-16:00 IST
        if (hours < 7 || hours >= 16) return;

        const targetLoadTime = await this.engine.getAlgoSetting('algo_master_cache_time', '09:00');

        // Load at target time (09:00 AM) or immediately on startup if within trading hours and not yet loaded today
        const isTimeReached = currentTimeStr >= targetLoadTime;
        if (isTimeReached && lastLoadedDate !== currentDateKey) {
          console.log(`AlgoEngine Scheduler: Master Data cache time ${targetLoadTime} reached. Loading active clients and strategies into memory...`);
          lastLoadedDate = currentDateKey;
          await masterDataCache.loadDailyMasterData(true);
        }
      } catch (err) {
        console.error('AlgoEngine Scheduler: Error in master data cache scheduler execution:', err);
      }
    };

    // Immediate initial check on startup
    checkAndLoad().catch(e => console.warn('AlgoEngine Scheduler: Initial master data load error:', e));

    (global as any).masterDataCacheInterval = setInterval(checkAndLoad, 30 * 1000); // Check every 30 seconds
  }

  startActiveTradesMonitoringScheduler() {
    console.log('AlgoEngine: Initialized Active Trades Exit Monitoring Scheduler (per-strategy check interval)');

    if ((global as any).activeTradesMonitoringInterval) {
      clearInterval((global as any).activeTradesMonitoringInterval);
    }

    const lastMonitoredByTrade: Map<string, number> = new Map();

    const checkOpenTradesExits = async () => {
      if (this.isMonitoringRunning) return;
      this.isMonitoringRunning = true;
      try {
        const istDateStr = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
        const istDate = new Date(istDateStr);
        const hours = istDate.getHours();
        const minutes = istDate.getMinutes();
        const currentTimeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

        const strategies = await prisma.strategy.findMany({ where: { status: 'active' } });
        if (strategies.length === 0) {
          this.isMonitoringRunning = false;
          return;
        }

        let isWithinActiveWindow = false;
        for (const strategy of strategies) {
          if (!strategy.configJson) continue;
          try {
            const config = JSON.parse(strategy.configJson);
            const preSelectTime = to24HourHHmm(config.basicInfo?.preSelectTime) || '09:15';
            const exitTime = to24HourHHmm(config.basicInfo?.exitTime) || '15:24';
            if (currentTimeStr >= preSelectTime && currentTimeStr <= exitTime) {
              isWithinActiveWindow = true;
              break;
            }
          } catch {}
        }

        const openTradesCount = await prisma.trade.count({ where: { status: 'open' } });
        if (!isWithinActiveWindow && openTradesCount === 0) {
          this.isMonitoringRunning = false;
          return;
        }

        const openTrades = await prisma.trade.findMany({
          where: { status: 'open' },
          include: { client: { include: { user: true } }, strategy: true }
        });

        if (openTrades.length === 0) {
          this.isMonitoringRunning = false;
          return;
        }

        for (const trade of openTrades) {
          if (!this.wsLive.subscribedSymbols.has(trade.symbol)) {
            this.wsLive.subscribeSymbols([trade.symbol]);
          }
        }

        const now = Date.now();

        const processTrade = async (trade: any) => {
          try {
            const client = trade.client;
            const strategy = trade.strategy;

            let checkIntervalMs = SCHEDULER_INTERVALS.TRADE_MONITOR;
            if (strategy.configJson) {
              try {
                const config = JSON.parse(strategy.configJson);
                const intervalSec = config?.basicInfo?.checkIntervalSec;
                if (intervalSec && Number(intervalSec) > 0) {
                  checkIntervalMs = Number(intervalSec) * 1000;
                }
                const trailingSl = Number(config?.stoploss?.trailingSL ?? -1);
                const trailingTgt = Number(config?.target?.trailingTarget ?? -1);
                if (trailingSl > 0 || trailingTgt > 0) {
                  // Trailing requires fast reactive loop: clamp interval to at most TRADE_MONITOR (10s)
                  checkIntervalMs = Math.min(checkIntervalMs, SCHEDULER_INTERVALS.TRADE_MONITOR);
                }
              } catch {}
            }

            const lastCheck = lastMonitoredByTrade.get(trade.id) || 0;
            if (now - lastCheck < checkIntervalMs) return;
            lastMonitoredByTrade.set(trade.id, now);

            if (!client.zerodhaApiKey || !client.accessToken) {
              console.warn(`AlgoEngine Monitor: Skipping trade ${trade.id} - missing client API key or access token.`);
              return;
            }

            // Auto-recovery: If trade is OPEN but slOrderId is missing (give it 30s so scheduleTradeMonitor can place it first)
            const filledTimeAgo = trade.updatedAt ? (new Date().getTime() - new Date(trade.updatedAt).getTime()) : 0;
            if (!trade.slOrderId && trade.entryOrderStatus === 'filled' && Number(trade.stopLoss) > 0 && Number(trade.quantity) > 0 && filledTimeAgo > 30000) {
              try {
                const config = strategy.configJson ? JSON.parse(strategy.configJson) : null;
                const exchangeParam = config?.basicInfo?.exchange || 'NSE';
                const isShortTrade = (trade.direction === 'SHORT');
                const slParams = {
                  exchange: exchangeParam,
                  tradingsymbol: trade.symbol,
                  transaction_type: isShortTrade ? 'BUY' as const : 'SELL' as const,
                  quantity: Number(trade.quantity),
                  order_type: 'SL-M' as const,
                  product: (trade.orderType || 'MIS') as any,
                  validity: 'DAY' as const,
                  trigger_price: Number(trade.stopLoss)
                };
                console.log(`AlgoEngine Monitor: Auto-recovering missing SL order for ${client.user?.name} (${trade.symbol})...`);
                const slRes = await KiteClient.placeOrder(client.zerodhaApiKey, client.accessToken, slParams, (client.proxyUrl || client.dedicatedIp));
                if (slRes?.status === 'success' && slRes.data?.order_id) {
                  trade.slOrderId = slRes.data.order_id;
                  await prisma.trade.update({
                    where: { id: trade.id },
                    data: { slOrderId: slRes.data.order_id, slOrderStatus: 'TRIGGER PENDING', slTriggerPrice: Number(trade.stopLoss) }
                  });
                  console.log(`AlgoEngine Monitor: Successfully auto-recovered SL order ${slRes.data.order_id} for ${client.user?.name}`);
                }
              } catch (recErr) {
                console.error(`AlgoEngine Monitor: Auto-recovery of SL order failed for trade ${trade.id}:`, recErr);
              }
            }

            const instrumentTokenStr = Object.entries(this.wsLive.instrumentToSymbol).find(([token, sym]) => sym === trade.symbol)?.[0];
            if (!instrumentTokenStr) {
              console.warn(`AlgoEngine Monitor: Could not find instrument token for symbol ${trade.symbol}. Fallback historical check will be disabled.`);
            }

            const today = new Date();
            const formatKiteDate = (date: Date) => {
              const y = date.getFullYear();
              const m = String(date.getMonth() + 1).padStart(2, '0');
              const d = String(date.getDate()).padStart(2, '0');
              return `${y}-${m}-${d}`;
            };
            const fromDateStr = formatKiteDate(new Date(today.getTime() - 24 * 60 * 60 * 1000));
            const toDateStr = formatKiteDate(today);

            const config = strategy.configJson ? JSON.parse(strategy.configJson) : null;
            if (!config || !config?.basicInfo?.exchange) {
              console.log(`AlgoEngine Monitor: Strategy ${strategy.name} has incomplete config for trade ${trade.id}. Skipping check.`);
              return;
            }
            const slPercent = Number(config.stoploss?.fixedPercent || 1);
            const targetPercent = Number(config.target?.profitPercent || 2);
            const slType = config.stoploss?.type || 'Fixed %';
            const targetType = config.target?.type || 'Profit %';
            const trailingSlStep = Number(config?.stoploss?.trailingSL ?? -1);
            const trailingTgtStep = Number(config?.target?.trailingTarget ?? -1);
            const marketProtectionVal = (config?.tradeAction?.marketProtection !== undefined && Number(config.tradeAction.marketProtection) >= 0)
              ? Number(config.tradeAction.marketProtection) : 0.05;
            // marketProtectionVal is set during entry creation; this is a fallback

            const entryPrice = Number(trade.entryPrice);
            const exchangeParam = config.basicInfo.exchange;
            const isShortTrade = (trade.direction === 'SHORT');
            let exitTriggered = false;
            let exitPrice = 0;
            let exitReason = '';

            let slComplete = false;
            let targetComplete = false;
            let virtualSlHit = false;
            let virtualTargetHit = false;

            // --- Priority 1: Check SL/Target order status via API ---
            if (trade.slOrderId || trade.targetOrderId) {
              let slAvgPrice = 0;
              let targetAvgPrice = 0;

              if (trade.slOrderId && trade.slOrderId !== 'REJECTED' && trade.slOrderStatus !== 'CANCELLED' && trade.slOrderStatus !== 'REJECTED' && trade.slOrderStatus !== 'VIRTUAL_PENDING') {
                try {
                  const slStatus = await KiteClient.getOrderById(client.zerodhaApiKey, client.accessToken, trade.slOrderId, (client.proxyUrl || client.dedicatedIp));
                  const slData = getLatestOrderState(slStatus?.data);
                  if (slStatus?.status === 'success' && slData) {
                    await prisma.trade.update({ where: { id: trade.id }, data: { slOrderStatus: slData.status === 'COMPLETE' ? 'filled' : slData.status } });
                    if (slData?.status === 'COMPLETE') {
                      slComplete = true;
                      slAvgPrice = Number(slData?.average_price || slData?.filled_price || 0);
                      console.log(`AlgoEngine Monitor: SL order ${trade.slOrderId} COMPLETE for ${trade.symbol} @ ₹${slAvgPrice}`);
                    } else if (slData?.status === 'CANCELLED' || slData?.status === 'REJECTED') {
                      console.log(`AlgoEngine Monitor: SL order ${trade.slOrderId} ${slData?.status}`);
                      await prisma.trade.update({ where: { id: trade.id }, data: { slOrderStatus: slData.status } });
                    }
                  }
                } catch (e) { console.warn(`AlgoEngine Monitor: SL order status check failed for ${trade.symbol}:`, e); }
              }

              if (trade.targetOrderId && trade.targetOrderId !== 'REJECTED' && trade.targetOrderStatus !== 'VIRTUAL_PENDING' && trade.targetOrderStatus !== 'filled') {
                try {
                  const tgtStatus = await KiteClient.getOrderById(client.zerodhaApiKey, client.accessToken, trade.targetOrderId, (client.proxyUrl || client.dedicatedIp));
                  const tgtData = getLatestOrderState(tgtStatus?.data);
                  if (tgtStatus?.status === 'success' && tgtData) {
                    await prisma.trade.update({ where: { id: trade.id }, data: { targetOrderStatus: tgtData.status === 'COMPLETE' ? 'filled' : tgtData.status } });
                    if (tgtData?.status === 'COMPLETE') {
                      targetComplete = true;
                      targetAvgPrice = Number(tgtData?.average_price || tgtData?.filled_price || 0);
                      console.log(`AlgoEngine Monitor: Target order ${trade.targetOrderId} COMPLETE for ${trade.symbol} @ ₹${targetAvgPrice}`);
                    } else if (tgtData?.status === 'CANCELLED' || tgtData?.status === 'REJECTED') {
                      console.log(`AlgoEngine Monitor: Target order ${trade.targetOrderId} on Zerodha is ${tgtData?.status}. Switching targetOrderStatus to VIRTUAL_PENDING for live LTP monitoring.`);
                      await prisma.trade.update({ where: { id: trade.id }, data: { targetOrderStatus: 'VIRTUAL_PENDING' } });
                    }
                  }
                } catch (e) { console.warn(`AlgoEngine Monitor: Target order status check failed for ${trade.symbol}:`, e); }
              }

              // Virtual SL monitoring check (if SL order failed/rejected on Zerodha)
              if (!exitTriggered && !slComplete && (!trade.slOrderId || trade.slOrderStatus === 'VIRTUAL_PENDING' || trade.slOrderStatus === 'REJECTED')) {
                const liveLtp = await this.getLiveStockPrice(client, exchangeParam, trade.symbol);
                if (liveLtp > 0 && trade.stopLoss) {
                  const slVal = Number(trade.stopLoss);
                  const isSlHit = isShortTrade ? (liveLtp >= slVal) : (liveLtp <= slVal);
                  if (isSlHit) {
                    slComplete = true;
                    virtualSlHit = true;
                    slAvgPrice = liveLtp;
                    console.log(`AlgoEngine Monitor: Virtual Stop-Loss Hit for ${trade.symbol} @ LTP ₹${liveLtp} (SL: ₹${slVal})`);
                  }
                }
              }

              // Virtual Target monitoring check (if Target order failed/rejected on Zerodha)
              if (!exitTriggered && !slComplete && (!trade.targetOrderId || trade.targetOrderStatus === 'VIRTUAL_PENDING' || trade.targetOrderStatus === 'REJECTED')) {
                const liveLtp = await this.getLiveStockPrice(client, exchangeParam, trade.symbol);
                if (liveLtp > 0 && trade.target) {
                  const targetVal = Number(trade.target);
                  const isTargetHit = isShortTrade ? (liveLtp <= targetVal) : (liveLtp >= targetVal);
                  if (isTargetHit) {
                    targetComplete = true;
                    virtualTargetHit = true;
                    targetAvgPrice = liveLtp;
                    console.log(`AlgoEngine Monitor: Virtual Target Hit for ${trade.symbol} @ LTP ₹${liveLtp} (Target: ₹${targetVal})`);
                  }
                }
              }

              if (slComplete) {
                exitTriggered = true;
                exitReason = 'SL Hit';

                if (trade.targetOrderId && trade.targetOrderId !== 'REJECTED') {
                  try {
                    await KiteClient.cancelOrder(client.zerodhaApiKey, client.accessToken, trade.targetOrderId, 'regular', (client.proxyUrl || client.dedicatedIp));
                    console.log(`AlgoEngine Monitor: Cancelled target order ${trade.targetOrderId} (SL hit first)`);
                  } catch (e) { console.warn(`AlgoEngine Monitor: Failed to cancel target order ${trade.targetOrderId}:`, e); }
                }

                let realFilledPrice = 0;
                // If SL was VIRTUAL (not placed on Zerodha), place a real MARKET exit order on Zerodha FIRST
                if (!trade.slOrderId || trade.slOrderStatus === 'VIRTUAL_PENDING' || trade.slOrderStatus === 'REJECTED') {
                  if (client.zerodhaApiKey && client.accessToken) {
                    try {
                      console.log(`AlgoEngine Monitor: Executing real MARKET exit order on Zerodha FIRST for Virtual SL Hit (${trade.symbol})...`);
                      let productParam = 'MIS';
                      const validProducts = ['MIS', 'CNC', 'NRML'];
                      if (validProducts.includes(trade.orderType)) productParam = trade.orderType;
                      const exitRes = await KiteClient.placeOrder(client.zerodhaApiKey, client.accessToken, {
                        exchange: exchangeParam,
                        tradingsymbol: trade.symbol,
                        transaction_type: isShortTrade ? 'BUY' : 'SELL',
                        quantity: Number(trade.quantity),
                        order_type: 'MARKET',
                        product: productParam as any,
                        validity: 'DAY'
                      }, (client.proxyUrl || client.dedicatedIp));

                      if (exitRes?.status === 'success' && exitRes.data?.order_id) {
                        console.log(`AlgoEngine Monitor: Virtual SL Market exit order placed on Zerodha: ${exitRes.data.order_id}. Waiting for fill...`);
                        await new Promise(r => setTimeout(r, 2000));
                        const fillData = await KiteClient.getOrderById(client.zerodhaApiKey, client.accessToken, exitRes.data.order_id, (client.proxyUrl || client.dedicatedIp));
                        const fillOrder = getLatestOrderState(fillData?.data);
                        realFilledPrice = Number(fillOrder?.average_price || fillOrder?.filled_price || 0);
                        if (realFilledPrice > 0) {
                          console.log(`AlgoEngine Monitor: Virtual SL real Zerodha fill price: ₹${realFilledPrice}`);
                        }
                      } else {
                        console.warn(`AlgoEngine Monitor: Virtual SL Market exit failed on Zerodha: ${exitRes?.message}`);
                      }
                    } catch (mktErr) {
                      console.error(`AlgoEngine Monitor: Failed to place Market exit order on Zerodha for Virtual SL:`, mktErr);
                    }
                  }
                }

                exitPrice = realFilledPrice > 0 ? realFilledPrice : (slAvgPrice > 0 ? slAvgPrice : Number(trade.stopLoss || (isShortTrade ? entryPrice * (1 + slPercent / 100) : entryPrice * (1 - slPercent / 100))));
              } else if (targetComplete) {
                exitTriggered = true;
                exitReason = 'Target Hit';

                if (trade.slOrderId && trade.slOrderId !== 'REJECTED') {
                  try {
                    await KiteClient.cancelOrder(client.zerodhaApiKey, client.accessToken, trade.slOrderId, 'regular', (client.proxyUrl || client.dedicatedIp));
                    console.log(`AlgoEngine Monitor: Cancelled SL order ${trade.slOrderId} (Target hit first)`);
                  } catch (e) { console.warn(`AlgoEngine Monitor: Failed to cancel SL order ${trade.slOrderId}:`, e); }
                }

                let realFilledPrice = 0;
                // If Target was VIRTUAL (not placed on Zerodha), place a real MARKET exit order on Zerodha FIRST
                if (!trade.targetOrderId || trade.targetOrderStatus === 'VIRTUAL_PENDING' || trade.targetOrderStatus === 'REJECTED') {
                  if (client.zerodhaApiKey && client.accessToken) {
                    try {
                      console.log(`AlgoEngine Monitor: Executing real MARKET exit order on Zerodha FIRST for Virtual Target Hit (${trade.symbol})...`);
                      let productParam = 'MIS';
                      const validProducts = ['MIS', 'CNC', 'NRML'];
                      if (validProducts.includes(trade.orderType)) productParam = trade.orderType;
                      const exitRes = await KiteClient.placeOrder(client.zerodhaApiKey, client.accessToken, {
                        exchange: exchangeParam,
                        tradingsymbol: trade.symbol,
                        transaction_type: isShortTrade ? 'BUY' : 'SELL',
                        quantity: Number(trade.quantity),
                        order_type: 'MARKET',
                        product: productParam as any,
                        validity: 'DAY'
                      }, (client.proxyUrl || client.dedicatedIp));

                      if (exitRes?.status === 'success' && exitRes.data?.order_id) {
                        console.log(`AlgoEngine Monitor: Virtual Target Market exit order placed on Zerodha: ${exitRes.data.order_id}. Waiting for fill...`);
                        await new Promise(r => setTimeout(r, 2000));
                        const fillData = await KiteClient.getOrderById(client.zerodhaApiKey, client.accessToken, exitRes.data.order_id, (client.proxyUrl || client.dedicatedIp));
                        const fillOrder = getLatestOrderState(fillData?.data);
                        realFilledPrice = Number(fillOrder?.average_price || fillOrder?.filled_price || 0);
                        if (realFilledPrice > 0) {
                          console.log(`AlgoEngine Monitor: Virtual Target real Zerodha fill price: ₹${realFilledPrice}`);
                        }
                      } else {
                        console.warn(`AlgoEngine Monitor: Virtual Target Market exit failed on Zerodha: ${exitRes?.message}`);
                      }
                    } catch (mktErr) {
                      console.error(`AlgoEngine Monitor: Failed to place Market exit order on Zerodha for Virtual Target:`, mktErr);
                    }
                  }
                }

                exitPrice = realFilledPrice > 0 ? realFilledPrice : (targetAvgPrice > 0 ? targetAvgPrice : Number(trade.target || (isShortTrade ? entryPrice * (1 - targetPercent / 100) : entryPrice * (1 + targetPercent / 100))));
              }

              // --- Trailing SL ---
              const hasSlOrder = trade.slOrderId && trade.slOrderId !== 'REJECTED' && trade.slOrderStatus !== 'CANCELLED' && trade.slOrderStatus !== 'REJECTED' && trade.slOrderStatus !== 'filled';
              if (!exitTriggered && hasSlOrder && (trade.slTriggerPrice || trade.stopLoss) && trailingSlStep > 0) {
                const price = await this.getLiveStockPrice(client, exchangeParam, trade.symbol);
                const priceFavourable = isShortTrade ? (price > 0 && price < entryPrice) : (price > 0 && price > entryPrice);
                if (priceFavourable) {
                  const currentSlTrigger = Number(trade.slTriggerPrice || trade.stopLoss);
                  const trailStepValue = entryPrice * (trailingSlStep / 100);
                  const priceMovePct = isShortTrade
                    ? ((entryPrice - price) / entryPrice) * 100
                    : ((price - entryPrice) / entryPrice) * 100;
                  const trailsToApply = Math.floor(priceMovePct / trailingSlStep);
                  if (trailsToApply > 0) {
                    const initialSl = Number(trade.originalStopLoss || trade.stopLoss || (isShortTrade ? entryPrice * (1 + slPercent / 100) : entryPrice * (1 - slPercent / 100)));
                    let newSlTrigger = isShortTrade
                      ? initialSl - (trailsToApply * trailStepValue)
                      : initialSl + (trailsToApply * trailStepValue);

                    // Safety guard: SL trigger must stay strictly on the valid side of live LTP
                    if (!isShortTrade && newSlTrigger >= price) {
                      newSlTrigger = price - 0.10;
                    } else if (isShortTrade && newSlTrigger <= price) {
                      newSlTrigger = price + 0.10;
                    }

                    const shouldUpdate = isShortTrade ? (newSlTrigger < currentSlTrigger) : (newSlTrigger > currentSlTrigger);
                    if (shouldUpdate) {
                      try {
                        const finalSlTrigger = await getTickSizeAndRound(client.zerodhaApiKey, client.accessToken, exchangeParam, trade.symbol, newSlTrigger);
                        const modRes = await KiteClient.modifyOrder(client.zerodhaApiKey, client.accessToken, trade.slOrderId, {
                          trigger_price: finalSlTrigger
                        }, (client.proxyUrl || client.dedicatedIp), 'regular');
                        if (modRes?.status === 'success') {
                          await prisma.trade.update({
                            where: { id: trade.id },
                            data: { 
                              slTriggerPrice: finalSlTrigger,
                              stopLoss: finalSlTrigger
                            }
                          });
                          console.log(`AlgoEngine Monitor: Trailing SL for ${trade.symbol}: ${currentSlTrigger} → ${finalSlTrigger} (price: ${price})`);
                        } else {
                          console.warn(`AlgoEngine Monitor: Trailing SL modify rejected for ${trade.symbol}:`, modRes?.message || JSON.stringify(modRes));
                        }
                      } catch (e) { console.warn(`AlgoEngine Monitor: Trailing SL modify failed for ${trade.symbol}:`, e); }
                    }
                  }
                }
              }

              // --- Trailing Target ---
              const hasTargetOrder = trade.targetOrderId && trade.targetOrderId !== 'REJECTED' && trade.targetOrderStatus !== 'CANCELLED' && trade.targetOrderStatus !== 'REJECTED' && trade.targetOrderStatus !== 'filled' && trade.targetOrderStatus !== 'VIRTUAL_PENDING';
              if (!exitTriggered && hasTargetOrder && (trade.target || trade.originalTarget) && trailingTgtStep > 0) {
                const price = await this.getLiveStockPrice(client, exchangeParam, trade.symbol);
                const priceFavourable = isShortTrade ? (price > 0 && price < entryPrice) : (price > 0 && price > entryPrice);
                if (priceFavourable) {
                  const currentTarget = Number(trade.target || trade.originalTarget);
                  const trailStepValue = entryPrice * (trailingTgtStep / 100);
                  const priceMovePct = isShortTrade
                    ? ((entryPrice - price) / entryPrice) * 100
                    : ((price - entryPrice) / entryPrice) * 100;
                  const trailsToApply = Math.floor(priceMovePct / trailingTgtStep);
                  if (trailsToApply > 0) {
                    const newTarget = isShortTrade
                      ? entryPrice - (trailsToApply * trailStepValue)
                      : entryPrice + (trailsToApply * trailStepValue);
                    const shouldUpdate = isShortTrade ? (newTarget < currentTarget) : (newTarget > currentTarget);
                    if (shouldUpdate) {
                      try {
                        const finalTarget = await getTickSizeAndRound(client.zerodhaApiKey, client.accessToken, exchangeParam, trade.symbol, newTarget);
                        const modRes = await KiteClient.modifyOrder(client.zerodhaApiKey, client.accessToken, trade.targetOrderId, {
                          price: finalTarget
                        }, (client.proxyUrl || client.dedicatedIp), 'regular');
                        if (modRes?.status === 'success') {
                          await prisma.trade.update({
                            where: { id: trade.id },
                            data: { target: finalTarget }
                          });
                          console.log(`AlgoEngine Monitor: Trailing Target for ${trade.symbol}: ${currentTarget} → ${finalTarget} (price: ${price})`);
                        } else {
                          console.warn(`AlgoEngine Monitor: Trailing Target modify rejected for ${trade.symbol}:`, modRes?.message || JSON.stringify(modRes));
                        }
                      } catch (e) { console.warn(`AlgoEngine Monitor: Trailing Target modify failed for ${trade.symbol}:`, e); }
                    }
                  }
                }
              }
            }

            // --- Priority 1.5: Check entry order for cancellation/rejection ---
            if (!exitTriggered && trade.entryOrderId) {
              try {
                const orderData = await KiteClient.getOrderById(client.zerodhaApiKey, client.accessToken, trade.entryOrderId, (client.proxyUrl || client.dedicatedIp));
                const latestOrder = getLatestOrderState(orderData?.data);
                const orderStatus = latestOrder?.status;
                if (orderStatus === 'CANCELLED' || orderStatus === 'REJECTED') {
                  await prisma.trade.update({
                    where: { id: trade.id },
                    data: { status: 'FAILED', entryOrderStatus: orderStatus }
                  });
                  console.warn(`AlgoEngine Monitor: Entry order ${trade.entryOrderId} ${orderStatus}. Trade ${trade.id} marked FAILED.`);
                  return;
                }
              } catch (e) {
                console.warn(`AlgoEngine Monitor: Entry order status check failed for ${trade.symbol}:`, e);
              }
            }

            // --- Priority 2: Entry placed but SL/Target not yet set ---
            if (!exitTriggered && !trade.slOrderId && !trade.targetOrderId && trade.entryOrderId && trade.slOrderStatus !== 'REJECTED' && trade.targetOrderStatus !== 'REJECTED' && trade.targetOrderStatus !== 'VIRTUAL_PENDING') {
              try {
                const entryStatus = await KiteClient.getOrderById(client.zerodhaApiKey, client.accessToken, trade.entryOrderId, (client.proxyUrl || client.dedicatedIp));
                const latestEntryOrder = getLatestOrderState(entryStatus?.data);
                if (entryStatus?.status === 'success' && latestEntryOrder) {
                  await prisma.trade.update({ where: { id: trade.id }, data: { entryOrderStatus: latestEntryOrder.status === 'COMPLETE' ? 'filled' : latestEntryOrder.status } });
                  if (latestEntryOrder.status === 'COMPLETE') {
                    // Try to acquire lock to prevent duplicate SL/Tgt orders
                    const lockRes = await prisma.trade.updateMany({
                      where: { 
                        id: trade.id,
                        OR: [
                          { slOrderStatus: null },
                          { slOrderStatus: { not: 'PROCESSING_SL_TGT' } }
                        ],
                        slOrderId: null
                      },
                      data: { slOrderStatus: 'PROCESSING_SL_TGT' }
                    });
                    if (lockRes.count === 0) {
                      console.log(`AlgoEngine Monitor: Trade ${trade.id} SL/Tgt is already being processed by another instance. Skipping.`);
                      return;
                    }

                    const filledPrice = Number(latestEntryOrder?.average_price || latestEntryOrder?.filled_price || 0);
                  if (filledPrice > 0) {
                    await prisma.trade.update({ where: { id: trade.id }, data: { entryPrice: filledPrice } });
                  }
                  // Entry fill hui — ab SL aur Target place karo
                  let newSlOrderId = trade.slOrderId || '';
                  let newTargetOrderId = trade.targetOrderId || '';
                  let productParam = 'MIS';
                  if (config?.basicInfo) {
                    const tradeType = config.basicInfo.tradeType;
                    const isFoSegment = config.basicInfo.segment === 'NSE F&O' || config.basicInfo.segment === 'Futures' || config.basicInfo.segment === 'Options';
                    productParam = (tradeType === 'Delivery' && !isFoSegment) ? 'CNC' : (tradeType === 'Carry Forward' || tradeType === 'Normal' || tradeType === 'NRML' || (tradeType === 'Delivery' && isFoSegment)) ? 'NRML' : 'MIS';
                  } else {
                    const validProducts = ['MIS', 'CNC', 'NRML'];
                    productParam = validProducts.includes(trade.orderType) ? trade.orderType : 'MIS';
                  }

                  const rawSlTrigger = Number(trade.slTriggerPrice || (filledPrice > 0 ? (isShortTrade ? filledPrice * (1 + slPercent / 100) : filledPrice * (1 - slPercent / 100)) : 0));
                  const rawTarget = Number(trade.target || (filledPrice > 0 ? (isShortTrade ? filledPrice * (1 - targetPercent / 100) : filledPrice * (1 + targetPercent / 100)) : 0));

                  let finalSlTrigger = rawSlTrigger;
                  let finalTarget = rawTarget;

                  if (client.zerodhaApiKey && client.accessToken) {
                    finalSlTrigger = await getTickSizeAndRound(client.zerodhaApiKey, client.accessToken, exchangeParam, trade.symbol, rawSlTrigger);
                    finalTarget = await getTickSizeAndRound(client.zerodhaApiKey, client.accessToken, exchangeParam, trade.symbol, rawTarget);
                  }

                  if (client.zerodhaApiKey && client.accessToken) {
                    if (!trade.slOrderId || trade.slOrderId === '' || trade.slOrderId === 'REJECTED') {
                      try {
                        // 10-second delay after opposite leg cancellation / entry fill to ensure Zerodha margin is freed up
                        console.log(`AlgoEngine Monitor: Waiting 10 seconds before placing Stop-Loss order for ${trade.symbol}...`);
                        await new Promise(resolve => setTimeout(resolve, 10000));

                        const slParams = {
                          exchange: exchangeParam, tradingsymbol: trade.symbol,
                          transaction_type: isShortTrade ? 'BUY' as const : 'SELL' as const, quantity: Number(trade.quantity),
                          order_type: 'SL-M' as const, product: productParam as any,
                          validity: 'DAY' as const,
                          trigger_price: finalSlTrigger,
                          market_protection: marketProtectionVal
                        };
                        const slRes = await KiteClient.placeOrder(client.zerodhaApiKey, client.accessToken, slParams, (client.proxyUrl || client.dedicatedIp));
                        if (slRes?.status === 'success' && slRes.data?.order_id) {
                          newSlOrderId = slRes.data.order_id;
                          await prisma.trade.update({ where: { id: trade.id }, data: { slOrderId: newSlOrderId, slOrderStatus: 'OPEN', slKiteResponse: slRes } });
                          console.log(`AlgoEngine Monitor: SL-M order placed on Zerodha: ${newSlOrderId} for ${trade.symbol} @ trigger ₹${finalSlTrigger}`);
                        } else if (slRes?.status === 'error') {
                          newSlOrderId = 'REJECTED';
                          await prisma.trade.update({ where: { id: trade.id }, data: { slOrderId: newSlOrderId, slOrderStatus: 'REJECTED', slKiteResponse: slRes } });
                          const errMsg = `Kite rejected SL order for ${trade.symbol}. Reason: ${slRes.message}`;
                          console.warn(`AlgoEngine Monitor: ${errMsg}`);
                          await logSystemEvent({
                            action: 'SL ORDER REJECTED',
                            oldValue: `Trade ID: ${trade.id}`,
                            newValue: errMsg
                          });
                        }
                      } catch (slErr) { console.warn(`AlgoEngine Monitor: SL placement failed for ${trade.symbol}:`, slErr); }
                    }

                    if (!trade.targetOrderId || trade.targetOrderId === '' || trade.targetOrderId === 'REJECTED') {
                      try {
                        // 30-second delay after SL order before sending Target LIMIT order to Zerodha
                        console.log(`AlgoEngine Monitor: Waiting 30 seconds after Stop-Loss order before placing Target order for ${trade.symbol}...`);
                        await new Promise(resolve => setTimeout(resolve, 30000));

                        const targetParams = {
                          exchange: exchangeParam, tradingsymbol: trade.symbol,
                          transaction_type: isShortTrade ? 'BUY' as const : 'SELL' as const, quantity: Number(trade.quantity),
                          order_type: 'LIMIT' as const, product: productParam as any,
                          validity: 'DAY' as const,
                          price: finalTarget
                        };
                        const tgtRes = await KiteClient.placeOrder(client.zerodhaApiKey, client.accessToken, targetParams, (client.proxyUrl || client.dedicatedIp));
                        if (tgtRes?.status === 'success' && tgtRes.data?.order_id) {
                          newTargetOrderId = tgtRes.data.order_id;
                          await prisma.trade.update({ where: { id: trade.id }, data: { targetOrderId: newTargetOrderId, targetOrderStatus: 'OPEN', targetKiteResponse: tgtRes } });
                          console.log(`AlgoEngine Monitor: Target LIMIT order placed on Zerodha: ${newTargetOrderId} for ${trade.symbol} @ ₹${finalTarget}`);
                        } else if (tgtRes?.status === 'error') {
                          newTargetOrderId = null;
                          await prisma.trade.update({ where: { id: trade.id }, data: { targetOrderStatus: 'VIRTUAL_PENDING', targetKiteResponse: tgtRes } });
                          const errMsg = `Kite rejected Target order for ${trade.symbol}. Reason: ${tgtRes.message}. Switched to VIRTUAL target monitoring.`;
                          console.warn(`AlgoEngine Monitor: ${errMsg}`);
                          await logSystemEvent({
                            action: 'TARGET ORDER VIRTUAL FALLBACK',
                            oldValue: `Trade ID: ${trade.id}`,
                            newValue: errMsg
                          });
                        }
                      } catch (tgtErr) {
                        newTargetOrderId = null;
                        await prisma.trade.update({ where: { id: trade.id }, data: { targetOrderStatus: 'VIRTUAL_PENDING' } });
                        console.warn(`AlgoEngine Monitor: Target placement failed for ${trade.symbol}, using VIRTUAL target monitoring:`, tgtErr);
                      }
                    }
                  } // Closes if (client.zerodhaApiKey && client.accessToken)

                  await prisma.trade.update({
                    where: { id: trade.id },
                    data: {
                      slOrderId: newSlOrderId || null,
                      targetOrderId: newTargetOrderId || null,
                      slTriggerPrice: finalSlTrigger,
                      target: finalTarget,
                      originalStopLoss: Number(trade.originalStopLoss) || rawSlTrigger,
                      originalTarget: Number(trade.originalTarget) || rawTarget
                    }
                  });
                  console.log(`AlgoEngine Monitor: Entry ${trade.entryOrderId} filled. SL: ${newSlOrderId || 'N/A'}, Target: ${newTargetOrderId || 'N/A'} placed for ${trade.symbol}.`);
                  return; // next cycle monitor karega SL/Target
                } // Closes if (latestEntryOrder.status === 'COMPLETE')

                if (latestEntryOrder.status !== 'COMPLETE') {
                  if (latestEntryOrder.status === 'CANCELLED' || latestEntryOrder.status === 'REJECTED') {
                    const rejectionMsg = latestEntryOrder.status_message || `Order ${latestEntryOrder.status} by broker.`;
                    await prisma.trade.update({ where: { id: trade.id }, data: { status: 'FAILED', exitReason: rejectionMsg } });
                    console.warn(`AlgoEngine Monitor: Entry order ${trade.entryOrderId} ${latestEntryOrder.status}. Reason: ${rejectionMsg}. Trade ${trade.id} marked FAILED.`);
                  } else {
                    const istTimeStr = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
                    if (config.basicInfo?.exitTime && istTimeStr >= to24HourHHmm(config.basicInfo.exitTime)) {
                      console.log(`AlgoEngine Monitor: Entry order ${trade.entryOrderId} for ${trade.symbol} is still ${latestEntryOrder.status} at market close. Cancelling entry order...`);
                      try {
                        await KiteClient.cancelOrder(client.zerodhaApiKey, client.accessToken, trade.entryOrderId, 'regular', (client.proxyUrl || client.dedicatedIp));
                      } catch (err) {
                        console.error(`AlgoEngine Monitor: Failed to cancel entry order ${trade.entryOrderId} at market close:`, err);
                      }
                      await prisma.trade.update({
                        where: { id: trade.id },
                        data: { status: 'FAILED', entryOrderStatus: latestEntryOrder.status }
                      });
                    }
                  }
                  return;
                }
              } // Closes if (entryStatus?.status === 'success' && latestEntryOrder)
            } catch (e) { 
              console.warn(`AlgoEngine Monitor: Entry status check failed for ${trade.symbol}:`, e); 
              // Fallback: If status check failed but we are past exit time, forcefully try to cancel it
              const istTimeStr = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
              if (config.basicInfo?.exitTime && istTimeStr >= to24HourHHmm(config.basicInfo.exitTime)) {
                console.log(`AlgoEngine Monitor: Force cancelling entry order ${trade.entryOrderId} for ${trade.symbol} at market close despite status fetch failure.`);
                try {
                  await KiteClient.cancelOrder(client.zerodhaApiKey, client.accessToken, trade.entryOrderId, 'regular', (client.proxyUrl || client.dedicatedIp));
                  await prisma.trade.update({
                    where: { id: trade.id },
                    data: { status: 'FAILED', entryOrderStatus: 'CANCELLED_FORCEFULLY' }
                  });
                  console.log(`AlgoEngine Monitor: Force cancel successful for ${trade.entryOrderId}.`);
                } catch (cancelErr) {
                  console.error(`AlgoEngine Monitor: Force cancel failed for ${trade.entryOrderId}:`, cancelErr);
                }
              }
            }
            } // Closes Priority 2 if statement

            // --- Priority 3: Fallback candle-based check (no SL/Target and no entry order) ---
            if (!exitTriggered && !trade.slOrderId && !trade.targetOrderId && !trade.entryOrderId) {
              if (instrumentTokenStr) {
                let intervalParam = '5minute';
                const tf = config?.basicInfo?.timeframe;
                if (tf === '1m' || tf === '1minute' || tf === 'minute') intervalParam = 'minute';
                else if (tf === '3m' || tf === '3minute') intervalParam = '3minute';
                else if (tf === '5m' || tf === '5minute') intervalParam = '5minute';
                else if (tf === '10m' || tf === '10minute') intervalParam = '10minute';
                else if (tf === '15m' || tf === '15minute') intervalParam = '15minute';
                else if (tf === '30m' || tf === '30minute') intervalParam = '30minute';
                else if (tf === '60m' || tf === '60minute' || tf === 'hour') intervalParam = '60minute';
                else if (tf === '1d' || tf === 'day') intervalParam = 'day';

                const res = await KiteClient.getHistoricalData(client.zerodhaApiKey, client.accessToken, instrumentTokenStr, intervalParam, fromDateStr, toDateStr, (client.proxyUrl || client.dedicatedIp));
                if (res.status === 'success' && Array.isArray(res.data?.candles) && res.data.candles.length > 0) {
                  const latestCandle = res.data.candles[res.data.candles.length - 1];
                  const currentClosePrice = Number(latestCandle[4]);
                  let fallbackSlPoints: number;
                  if (slType === 'Fixed Points') {
                    if (!config?.stoploss?.fixedPoints) return;
                    fallbackSlPoints = config.stoploss.fixedPoints;
                  } else {
                    fallbackSlPoints = entryPrice * (slPercent / 100);
                  }
                  if (fallbackSlPoints <= 0) fallbackSlPoints = 1;
                  const stopLossLevel = isShortTrade ? entryPrice + fallbackSlPoints : entryPrice - fallbackSlPoints;
                  let targetLevel: number;
                  if (targetType === 'Risk Reward Ratio') {
                    if (!config?.target?.riskRewardRatio) return;
                    const rr = config.target.riskRewardRatio;
                    targetLevel = isShortTrade ? entryPrice - (fallbackSlPoints * rr) : entryPrice + (fallbackSlPoints * rr);
                  } else {
                    targetLevel = isShortTrade ? entryPrice * (1 - targetPercent / 100) : entryPrice * (1 + targetPercent / 100);
                  }

                  console.log(`AlgoEngine Monitor: Trade ${trade.id} (${trade.symbol}) | Entry: ₹${entryPrice.toFixed(2)} | Current: ₹${currentClosePrice.toFixed(2)} | SL: ₹${stopLossLevel.toFixed(2)} | Target: ₹${targetLevel.toFixed(2)}`);

                  const slHit = isShortTrade ? (currentClosePrice >= stopLossLevel) : (currentClosePrice <= stopLossLevel);
                  const targetHit = isShortTrade ? (currentClosePrice <= targetLevel) : (currentClosePrice >= targetLevel);
                  if (slHit) {
                    exitTriggered = true;
                    exitPrice = currentClosePrice;
                    exitReason = 'SL Hit (candle)';
                  } else if (targetHit) {
                    exitTriggered = true;
                    exitPrice = currentClosePrice;
                    exitReason = 'Target Hit (candle)';
                  }
                }
              } else {
                console.warn(`AlgoEngine Monitor: Skipping fallback historical check for trade ${trade.id} - missing instrument token.`);
              }
            }

            // --- Market Close Check ---
            if (config.basicInfo?.exitTime && !exitTriggered) {
              const istTimeStr = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
              if (istTimeStr >= to24HourHHmm(config.basicInfo.exitTime)) {
                exitTriggered = true;
                const liveLtp = await this.getLiveStockPrice(client, exchangeParam, trade.symbol);
                exitPrice = liveLtp > 0 ? liveLtp : Number(trade.entryPrice);
                exitReason = `Market Close (${config.basicInfo.exitTime})`;
                console.log(`AlgoEngine Monitor: Market close time ${config.basicInfo.exitTime} reached for trade ${trade.id} (${trade.symbol}). Forcing exit at LTP ₹${exitPrice}.`);

                // Cancel pending orders before exiting
                if (trade.slOrderId) {
                  try { await KiteClient.cancelOrder(client.zerodhaApiKey, client.accessToken, trade.slOrderId, 'regular', (client.proxyUrl || client.dedicatedIp)); } catch (e) { }
                }
                if (trade.targetOrderId) {
                  try { await KiteClient.cancelOrder(client.zerodhaApiKey, client.accessToken, trade.targetOrderId, 'regular', (client.proxyUrl || client.dedicatedIp)); } catch (e) { }
                }
              }
            }

            // --- Exit Execution ---
            if (exitTriggered) {
              console.log(`AlgoEngine Monitor: EXIT TRIGGERED for trade ${trade.id} (${trade.symbol}) due to ${exitReason} at ₹${exitPrice.toFixed(2)}.`);

              let sellRes: any = null;
              let isManualExit = (!slComplete && !targetComplete) || virtualSlHit || virtualTargetHit;

              if (isManualExit) {
                let productToUse = 'MIS';
                if (config?.basicInfo) {
                  const tradeType = config.basicInfo.tradeType;
                  const isFoSegment = config.basicInfo.segment === 'NSE F&O' || config.basicInfo.segment === 'Futures' || config.basicInfo.segment === 'Options';
                  productToUse = (tradeType === 'Delivery' && !isFoSegment) ? 'CNC' : (tradeType === 'Carry Forward' || tradeType === 'Normal' || tradeType === 'NRML' || (tradeType === 'Delivery' && isFoSegment)) ? 'NRML' : 'MIS';
                } else {
                  const validProducts = ['MIS', 'CNC', 'NRML'];
                  productToUse = validProducts.includes(trade.orderType) ? trade.orderType : 'MIS';
                }

                const sellParams = {
                  exchange: exchangeParam,
                  tradingsymbol: trade.symbol,
                  transaction_type: isShortTrade ? 'BUY' as const : 'SELL' as const,
                  quantity: trade.quantity,
                  order_type: 'MARKET' as const,
                  product: productToUse as any,
                  validity: 'DAY' as const,
                  market_protection: marketProtectionVal
                };

                sellRes = await KiteClient.placeOrder(client.zerodhaApiKey, client.accessToken, sellParams, (client.proxyUrl || client.dedicatedIp));

                // Actual fill price fetch karo (2.5 sec wait karo fill hone do)
                if (sellRes?.status === 'success' && sellRes?.data?.order_id) {
                  try {
                    await new Promise(r => setTimeout(r, 2500));
                    const fillData = await KiteClient.getOrderById(client.zerodhaApiKey, client.accessToken, sellRes.data.order_id, (client.proxyUrl || client.dedicatedIp));
                    const fillOrder = getLatestOrderState(fillData?.data);
                    const actualFillPrice = Number(fillOrder?.average_price || 0);
                    if (actualFillPrice > 0) {
                      exitPrice = actualFillPrice; // ← Actual market sell price
                      console.log(`AlgoEngine Monitor: Market Close actual fill price for ${trade.symbol}: ₹${actualFillPrice}`);
                    }
                  } catch (e) {
                    console.warn(`AlgoEngine Monitor: Could not fetch fill price for ${trade.symbol}, using LTP fallback.`);
                    // Fallback: Live price lookup
                    const ltp = await this.getLiveStockPrice(client, exchangeParam, trade.symbol);
                    if (ltp > 0) exitPrice = ltp;
                  }
                }
              } else {
                sellRes = { status: 'success', data: { order_id: slComplete ? trade.slOrderId : trade.targetOrderId } };
              }

              if (sellRes && sellRes.status === 'success') {
                const sellOrderId = sellRes.data?.order_id || 'manual-exit';
                const pnlValue = isShortTrade ? (entryPrice - exitPrice) * trade.quantity : (exitPrice - entryPrice) * trade.quantity;
                const newStatus = exitReason.toLowerCase().includes('sl') ? 'sl_hit' : (exitReason.toLowerCase().includes('target') ? 'target_hit' : 'closed');

                const updateData: any = {
                  status: newStatus,
                  exitPrice: exitPrice,
                  exitTime: new Date(),
                  exitReason: exitReason,
                  pnl: pnlValue,
                  kiteResponse: sellRes
                };

                if (slComplete) {
                  updateData.targetOrderStatus = 'CANCELLED';
                } else if (targetComplete) {
                  updateData.slOrderStatus = 'CANCELLED';
                } else {
                  // This is market close or manual exit
                  if (trade.slOrderId) updateData.slOrderStatus = 'CANCELLED';
                  if (trade.targetOrderId) updateData.targetOrderStatus = 'CANCELLED';
                }

                await prisma.trade.update({
                  where: { id: trade.id },
                  data: updateData
                });

                await prisma.strategyLog.create({
                  data: {
                    strategyId: strategy.id,
                    message: `Trade Closed for ${client.user.name}: ${isShortTrade ? 'Covered (Short)' : 'Sold (Long)'} ${trade.quantity} ${trade.symbol} @ ₹${exitPrice.toFixed(2)} (${exitReason}). P&L: ₹${pnlValue.toFixed(2)}`,
                    logType: 'trade'
                  }
                });

                await logSystemEvent({
                  action: 'AUTO TRADE CLOSED',
                  oldValue: `Trade ID: ${trade.id}`,
                  newValue: `${isShortTrade ? 'Covered (Short)' : 'Sold (Long)'} ${trade.quantity} ${trade.symbol} @ ₹${exitPrice.toFixed(2)} | ${exitReason} | P&L: ₹${pnlValue.toFixed(2)}`
                });
              } else {
                console.error(`AlgoEngine Monitor: Failed to place exit order for ${trade.symbol}:`, sellRes?.message);
                const fallbackExitPrice = exitPrice > 0 ? exitPrice : Number(trade.entryPrice);
                const fallbackPnl = isShortTrade ? (entryPrice - fallbackExitPrice) * trade.quantity : (fallbackExitPrice - entryPrice) * trade.quantity;
                await prisma.trade.update({
                  where: { id: trade.id },
                  data: {
                    status: 'FAILED',
                    exitPrice: fallbackExitPrice,
                    exitTime: new Date(),
                    exitReason: `Exit failed: ${sellRes?.message || 'Unknown'}`,
                    pnl: fallbackPnl,
                    targetOrderStatus: 'CANCELLED',
                    slOrderStatus: trade.slOrderId ? 'CANCELLED' : trade.slOrderStatus,
                    kiteResponse: sellRes
                  }
                });
                await prisma.strategyLog.create({
                  data: {
                    strategyId: strategy.id,
                    message: `Exit failed for ${client.user.name} (${trade.symbol}): ${sellRes?.message || 'Unknown'}. Calculated Virtual P&L: ₹${fallbackPnl.toFixed(2)}.`,
                    logType: 'error'
                  }
                });
                await logSystemEvent({
                  action: 'AUTO TRADE EXIT FAILED',
                  oldValue: `Trade ID: ${trade.id}`,
                  newValue: `Failed exit for ${client.user.name} (${trade.symbol}) | Error: ${sellRes?.message || 'Unknown'} | Fallback P&L: ₹${fallbackPnl.toFixed(2)}`
                });
              }
            }
          } catch (tradeErr: any) {
            console.error(`AlgoEngine Monitor: Error processing trade ${trade.id}:`, tradeErr);
          }
        };

        for (let i = 0; i < openTrades.length; i += TradingScheduler.TRADE_MONITOR_CONCURRENCY) {
          const batch = openTrades.slice(i, i + TradingScheduler.TRADE_MONITOR_CONCURRENCY);
          await Promise.allSettled(batch.map(trade => processTrade(trade)));
        }

        // --- OCO Monitoring: Cancel loser leg's orders if one leg filled ---
        try {
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const dualLegTrades = await prisma.trade.findMany({
            where: {
              dualLegGroupId: { not: null },
              createdAt: { gte: today },
              status: { in: ['pending', 'open', 'closed'] }
            },
            include: { client: { include: { user: true } } }
          });

          const groups = new Map<string, typeof dualLegTrades>();
          for (const t of dualLegTrades) {
            const gId = t.dualLegGroupId!;
            if (!groups.has(gId)) groups.set(gId, []);
            groups.get(gId)!.push(t);
          }

          for (const [gId, trades] of groups) {
            const filled = trades.filter(t => (t.status === 'open' || t.status === 'closed') && (t.entryOrderStatus === 'filled' || t.entryOrderStatus === 'COMPLETE'));
            const filledIds = new Set(filled.map(t => t.id));
            const losers = trades.filter(t => t.status !== 'closed' && t.status !== 'cancelled' && !filledIds.has(t.id));

            if (filled.length > 0 && losers.length > 0) {
              for (const loser of losers) {
                console.log(`AlgoEngine Monitor: OCO — Leg "${loser.legName}" lost to "${filled[0].legName}" for group ${gId}. Cancelling all orders.`);
                const clientCred = loser.client;
                if (clientCred?.zerodhaApiKey && clientCred?.accessToken) {
                  // Cancel entry order
                  if (loser.entryOrderId) {
                    try {
                      await KiteClient.cancelOrder(clientCred.zerodhaApiKey, clientCred.accessToken, loser.entryOrderId, 'regular', (clientCred.proxyUrl || clientCred.dedicatedIp));
                    } catch (e) { console.warn(`OCO: Failed to cancel entry ${loser.entryOrderId}:`, e); }
                  }
                  // Cancel SL order
                  if (loser.slOrderId) {
                    try {
                      await KiteClient.cancelOrder(clientCred.zerodhaApiKey, clientCred.accessToken, loser.slOrderId, 'regular', (clientCred.proxyUrl || clientCred.dedicatedIp));
                    } catch (e) { console.warn(`OCO: Failed to cancel SL ${loser.slOrderId}:`, e); }
                  }
                  // Cancel Target order
                  if (loser.targetOrderId) {
                    try {
                      await KiteClient.cancelOrder(clientCred.zerodhaApiKey, clientCred.accessToken, loser.targetOrderId, 'regular', (clientCred.proxyUrl || clientCred.dedicatedIp));
                    } catch (e) { console.warn(`OCO: Failed to cancel Target ${loser.targetOrderId}:`, e); }
                  }
                }
                await prisma.trade.update({
                  where: { id: loser.id },
                  data: { status: 'cancelled', entryOrderStatus: 'CANCELLED', exitReason: `OCO: Leg "${filled[0]?.legName || 'other'}" filled first` }
                });
              }
            }
          }
        } catch (ocoErr) {
          console.error('AlgoEngine Monitor: OCO monitoring error:', ocoErr);
        }
      } catch (err) {
        console.error('AlgoEngine Monitor: Error in open trades monitoring cron loop:', err);
      } finally {
        this.isMonitoringRunning = false;
      }
    };

    (global as any).activeTradesMonitoringInterval = setInterval(checkOpenTradesExits, SCHEDULER_INTERVALS.TRADE_MONITOR);
  }

  private async recordOhlcSnapshot(timeStr: string, dateStr: string) {
    try {
      console.log(`AlgoEngine Scheduler: Recording OHLC snapshot for ${dateStr} ${timeStr}...`);
      const stocks = this.wsLive.getStocks();
      if (!stocks || stocks.length === 0) {
        console.warn('AlgoEngine Scheduler: No stocks in WebSocket state to record OHLC.');
        return;
      }

      // Format dateStr to YYYY-MM-DD
      const dateObj = new Date();
      const yyyy = dateObj.getFullYear();
      const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
      const dd = String(dateObj.getDate()).padStart(2, '0');
      const formattedDate = `${yyyy}-${mm}-${dd}`;

      // Perform upsert for each stock
      let count = 0;
      for (const stock of stocks) {
        if (!stock.symbol) continue;
        const open = stock.open || stock.ltp || 0;
        const high = stock.high || stock.ltp || 0;
        const low = stock.low || stock.ltp || 0;
        const close = stock.ltp || 0;

        if (close <= 0) continue;

        await prisma.historicalOhlc.upsert({
          where: {
            date_time_symbol: {
              date: formattedDate,
              time: timeStr,
              symbol: stock.symbol
            }
          },
          update: {
            open,
            high,
            low,
            close
          },
          create: {
            date: formattedDate,
            time: timeStr,
            symbol: stock.symbol,
            open,
            high,
            low,
            close
          }
        });
        count++;
      }
      console.log(`AlgoEngine Scheduler: Successfully saved ${count} OHLC stock snapshots for ${formattedDate} at ${timeStr}.`);
    } catch (err) {
      console.error('AlgoEngine Scheduler: Failed to record OHLC snapshot:', err);
    }
  }

  private async recordMarketWatchSnapshot(timeStr: string) {
    const https = await import('https');
    const zlib = await import('zlib');

    const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
    const agent = new https.Agent({ keepAlive: true, rejectUnauthorized: false });

    const dateObj = new Date();
    const formattedDate = dateObj.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    const INDICES = [
      'NIFTY 50', 'NIFTY BANK', 'NIFTY FIN SERVICE', 'NIFTY MID SELECT',
      'NIFTY NEXT 50', 'NIFTY 100', 'NIFTY 200', 'NIFTY 500',
      'NIFTY MIDCAP 100', 'NIFTY MIDCAP 150', 'NIFTY MIDCAP 50',
      'NIFTY SMALLCAP 100', 'NIFTY SMALLCAP 250', 'NIFTY SMALLCAP 50',
      'NIFTY TOTAL MARKET', 'NIFTY MICROCAP 250', 'NIFTY LARGEMIDCAP 250',
      'NIFTY AUTO', 'NIFTY FMCG', 'NIFTY IT', 'NIFTY METAL',
      'NIFTY PHARMA', 'NIFTY REALTY', 'NIFTY PSU BANK', 'NIFTY PRIVATE BANK',
      'NIFTY OIL & GAS', 'NIFTY HEALTHCARE INDEX', 'NIFTY CONSUMER DURABLES',
      'NIFTY MEDIA', 'NIFTY CHEMICALS', 'NIFTY CEMENT',
      'SECURITIES IN F&O', 'PERMITTED TO TRADE',
    ];

    const httpGet = (
      url: string,
      headers: Record<string, string>,
      redirectCount = 0
    ): Promise<{ status: number; body: string; cookies: string[] }> =>
      new Promise((resolve, reject) => {
        if (redirectCount > 5) return reject(new Error('Too many redirects from NSE'));
        const parsed = new URL(url);
        const req = https.request(
          { hostname: parsed.hostname, path: parsed.pathname + parsed.search, method: 'GET', headers, agent, timeout: 15000 },
          (res) => {
            const cookies: string[] = [];
            const raw = res.headers['set-cookie'];
            if (Array.isArray(raw)) cookies.push(...raw.map((c: string) => c.split(';')[0].trim()));
            else if (raw) cookies.push((raw as string).split(';')[0].trim());

            // Follow HTTP 301, 302, 307, 308 redirects automatically
            if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
              const nextUrl = new URL(res.headers.location, url).toString();
              const nextHeaders = { ...headers };
              if (cookies.length > 0) {
                const currentCookie = nextHeaders['Cookie'] || '';
                nextHeaders['Cookie'] = currentCookie ? `${currentCookie}; ${cookies.join('; ')}` : cookies.join('; ');
              }
              res.resume();
              return resolve(httpGet(nextUrl, nextHeaders, redirectCount + 1));
            }

            const chunks: Buffer[] = [];
            const enc = res.headers['content-encoding'] ?? '';
            let stream: NodeJS.ReadableStream = res;
            if (enc.includes('br')) stream = res.pipe(zlib.createBrotliDecompress());
            else if (enc.includes('gzip')) stream = res.pipe(zlib.createGunzip());
            stream.on('data', (c: Buffer) => chunks.push(c));
            stream.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8'), cookies }));
            stream.on('error', reject);
          }
        );
        req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
        req.on('error', reject);
        req.end();
      });

    try {
      console.log(`AlgoEngine Scheduler: Recording Market Watch snapshot for ${formattedDate} ${timeStr}...`);

      // Step 1: Get NSE cookies from live equity market page (.in domain)
      const base = { 'User-Agent': UA, 'Accept': 'text/html,*/*;q=0.8', 'Accept-Encoding': 'gzip, deflate, br', 'Accept-Language': 'en-US,en;q=0.9', 'Connection': 'keep-alive' };
      const cookieMap: Record<string, string> = {};
      const r2 = await httpGet('https://www.nseindia.in/market-data/live-equity-market', { ...base, 'Referer': 'https://www.nseindia.in/' });
      for (const c of r2.cookies) { const eq = c.indexOf('='); if (eq > 0) cookieMap[c.slice(0, eq)] = c.slice(eq + 1); }
      const cookies = Object.entries(cookieMap).map(([k, v]) => `${k}=${v}`).join('; ');

      // Step 2: Fetch all indices concurrently for exact point-in-time snapshot
      const fetchAllIndices = async () => {
        return Promise.all(
          INDICES.map(async (indexName) => {
            try {
              const url = `https://www.nseindia.in/api/NextApi/apiClient/marketWatchApi?functionName=getIndicesData&symbol=${encodeURIComponent(indexName)}`;
              const r = await httpGet(url, {
                'User-Agent': UA, 'Accept': 'application/json, text/plain, */*',
                'Accept-Encoding': 'gzip, deflate, br', 'Accept-Language': 'en-US,en;q=0.9',
                'Referer': 'https://www.nseindia.in/market-data/live-equity-market',
                'Cookie': cookies, 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin',
              });
              if (r.status === 200) {
                const d = JSON.parse(r.body);
                return { indexName, data: d?.data?.data || [] };
              }
            } catch {}
            return { indexName, data: [] };
          })
        );
      };

      console.log(`AlgoEngine Scheduler: Fetching 31 indices concurrently from NSE...`);
      let results = await fetchAllIndices();

      // If at 09:16 (or early market open) broad indices like NIFTY 500 have <= 1 item (only index header, no constituents yet),
      // wait 15 seconds and retry up to 3 times to allow NSE constituent stream to finish loading.
      let n500 = results.find(r => r.indexName === 'NIFTY 500');
      let retryAttempts = 1;
      while ((!n500 || n500.data.length <= 1) && retryAttempts <= 3) {
        console.log(`AlgoEngine Scheduler: NIFTY 500 has only ${n500?.data?.length || 0} items at ${timeStr}. Waiting 15s for NSE constituent stream (attempt ${retryAttempts}/3)...`);
        await new Promise(res => setTimeout(res, 15000));
        results = await fetchAllIndices();
        n500 = results.find(r => r.indexName === 'NIFTY 500');
        retryAttempts++;
      }

      // Step 3: Save to DB sequentially to avoid DB connection spikes
      let saved = 0, failed = 0;
      for (const { indexName, data } of results) {
        // Constituents must be > 1 (length === 1 is just the index header, not stocks)
        if (data.length > 1) {
          try {
            await prisma.marketWatchSnapshot.upsert({
              where: { indexName_date_timeSlot: { indexName, date: formattedDate, timeSlot: timeStr } },
              update: { data },
              create: { indexName, date: formattedDate, timeSlot: timeStr, data },
            });
            saved++;
          } catch {
            failed++;
          }
        } else {
          failed++;
        }
      }
      console.log(`AlgoEngine Scheduler: Market Watch snapshot done — ${saved} saved, ${failed} failed for ${formattedDate} ${timeStr}.`);
    } catch (err) {
      console.error('AlgoEngine Scheduler: Failed to record Market Watch snapshot:', err);
    }
  }

  startEODReconciliationScheduler() {
    console.log('AlgoEngine: Initialized EOD Failed Trade Reconciliation Scheduler (15:35 IST)');

    if ((global as any).eodReconciliationInterval) {
      clearInterval((global as any).eodReconciliationInterval);
    }

    let lastReconciledDate = '';

    const checkAndReconcile = async () => {
      try {
        const istDateStr = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
        const istDate = new Date(istDateStr);
        const hours = istDate.getHours();
        const minutes = istDate.getMinutes();
        const currentDateKey = istDate.toLocaleDateString();
        const currentTimeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

        // Run exactly at 15:35 IST once per day
        if (currentTimeStr === '15:35' && lastReconciledDate !== currentDateKey) {
          console.log(`AlgoEngine Scheduler: EOD Reconciliation time reached. Checking for failed intraday trades...`);
          lastReconciledDate = currentDateKey;

          const todayStart = new Date();
          todayStart.setHours(0, 0, 0, 0);

          // 1. Fetch FAILED trades from today with "Exit failed" reason
          const failedTrades = await prisma.trade.findMany({
            where: {
              status: 'FAILED',
              exitReason: { contains: 'Exit failed' },
              createdAt: { gte: todayStart }
            },
            include: { client: { include: { user: true } }, strategy: true }
          });

          if (failedTrades.length === 0) {
            console.log(`AlgoEngine Scheduler: No failed trades to reconcile today.`);
            return;
          }

          console.log(`AlgoEngine Scheduler: Found ${failedTrades.length} failed trades to reconcile.`);

          // 2. Group by client to minimize API calls (1 getOrders per client)
          const tradesByClient = new Map<string, typeof failedTrades>();
          for (const trade of failedTrades) {
            const clientId = trade.clientId;
            if (!tradesByClient.has(clientId)) tradesByClient.set(clientId, []);
            tradesByClient.get(clientId)!.push(trade);
          }

          // 3. Process each client sequentially
          for (const [clientId, trades] of tradesByClient) {
            const client = trades[0].client;
            if (!client.zerodhaApiKey || !client.accessToken) continue;

            try {
              // Fetch full order book from Kite
              const ordersRes = await KiteClient.getOrders(client.zerodhaApiKey, client.accessToken, (client.proxyUrl || client.dedicatedIp));
              if (ordersRes?.status === 'success' && Array.isArray(ordersRes.data)) {
                const kiteOrders = ordersRes.data;

                for (const trade of trades) {
                  const isShortTrade = (trade.direction === 'SHORT');
                  const expectedExitTransactionType = isShortTrade ? 'BUY' : 'SELL';
                  const expectedProduct = trade.orderType || 'MIS';

                  // Find a matching order
                  const matchingOrder = kiteOrders.find((o: any) =>
                    o.tradingsymbol === trade.symbol &&
                    o.transaction_type === expectedExitTransactionType &&
                    o.product === expectedProduct &&
                    o.status === 'COMPLETE' &&
                    new Date(o.order_timestamp).getTime() > new Date(trade.createdAt).getTime()
                  );

                  if (matchingOrder && matchingOrder.average_price > 0) {
                    const actualExitPrice = Number(matchingOrder.average_price);
                    
                    // Fetch exact entry price from Kite orderbook to prevent precision loss (Decimal 12,2 rounding)
                    let exactEntryPrice = Number(trade.entryPrice);
                    if (trade.entryOrderId) {
                      const entryOrder = kiteOrders.find((o: any) => o.order_id === trade.entryOrderId);
                      if (entryOrder && entryOrder.average_price > 0) {
                        exactEntryPrice = Number(entryOrder.average_price);
                      }
                    }

                    const pnlValue = isShortTrade
                      ? (exactEntryPrice - actualExitPrice) * trade.quantity
                      : (actualExitPrice - exactEntryPrice) * trade.quantity;

                    // Update Trade in DB
                    await prisma.trade.update({
                      where: { id: trade.id },
                      data: {
                        status: 'closed',
                        exitPrice: actualExitPrice,
                        exitReason: 'Broker Auto-Square Off (Reconciled)',
                        pnl: pnlValue,
                        exitTime: new Date(matchingOrder.order_timestamp),
                      }
                    });

                    // Log the reconciliation
                    await prisma.strategyLog.create({
                      data: {
                        strategyId: trade.strategyId,
                        message: `Trade Reconciled for ${client.user?.name}: ${isShortTrade ? 'Covered (Short)' : 'Sold (Long)'} ${trade.quantity} ${trade.symbol} @ ₹${actualExitPrice.toFixed(2)} (Broker Auto-Square Off). P&L: ₹${pnlValue.toFixed(2)}`,
                        logType: 'trade'
                      }
                    });

                    await logSystemEvent({
                      action: 'EOD TRADE RECONCILED',
                      oldValue: `Trade ID: ${trade.id} | Status: FAILED | Fallback Exit: ₹${trade.exitPrice}`,
                      newValue: `Status: closed | Actual Exit: ₹${actualExitPrice.toFixed(2)} | P&L: ₹${pnlValue.toFixed(2)}`
                    });

                    console.log(`AlgoEngine Scheduler: Successfully reconciled trade ${trade.id} for ${client.user?.name} at ₹${actualExitPrice}.`);
                  } else {
                    console.log(`AlgoEngine Scheduler: No matching completed exit order found in Kite for trade ${trade.id}.`);
                  }
                }
              } else {
                console.warn(`AlgoEngine Scheduler: Failed to fetch Kite orders for reconciliation for client ${client.user?.name}.`);
              }
            } catch (kiteErr) {
              console.error(`AlgoEngine Scheduler: API error during reconciliation for client ${client.user?.name}:`, kiteErr);
            }
          }
        }
      } catch (err) {
        console.error('AlgoEngine Scheduler: Error in EOD Reconciliation cron interval execution:', err);
      }
    };

    // Check every minute if it's 15:35
    (global as any).eodReconciliationInterval = setInterval(checkAndReconcile, 60000);
  }
}
