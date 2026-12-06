'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Card } from '../../../../shared/components/views/Card';
import { Button } from '../../../../shared/components/views/Button';
import { 
  ArrowLeft, 
  CheckCircle2, 
  Shield, 
  Server, 
  Globe,
  User, 
  Mail, 
  Lock, 
  Key, 
  Eye, 
  EyeOff, 
  Coins, 
  Activity,
  ChevronRight,
  Info,
  Pencil,
  TrendingUp,
  Copy,
  Check
} from 'lucide-react';
import { useAppViewModel } from '../../../../shared/viewmodels/AppContext';
import { Modal } from '../../../../shared/components/views/Modal';
import { API_ENDPOINTS, APP_ROUTES } from '../../../../core/constants';
import { api } from '../../../../shared/services/api';
import { KiteClient } from '../../../../shared/services/kite';

export default function ClientDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const { clients, updateClient } = useAppViewModel();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [zerodhaClientId, setZerodhaClientId] = useState('');
  const [zerodhaApiKey, setZerodhaApiKey] = useState('');
  const [zerodhaApiSecret, setZerodhaApiSecret] = useState('');
  const [zerodhaPassword, setZerodhaPassword] = useState('');
  const [zerodhaTotpSecret, setZerodhaTotpSecret] = useState('');
  const [capital, setCapital] = useState('');
  const [perDayTradeAmount, setPerDayTradeAmount] = useState('');
  const [tradingStatus, setTradingStatus] = useState('inactive');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [margins, setMargins] = useState<any>(null);
  const [marginError, setMarginError] = useState<string | null>(null);
  const [panNumber, setPanNumber] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [dob, setDob] = useState('');
  const [kycStatus, setKycStatus] = useState('pending');
  const [accountStatus, setAccountStatus] = useState('active');
  const [productTypeId, setProductTypeId] = useState('');
  const [productTypes, setProductTypes] = useState<any[]>([]);
  const [strategyId, setStrategyId] = useState('');
  const [strategies, setStrategies] = useState<any[]>([]);
  const [selectedStrategyIds, setSelectedStrategyIds] = useState<string[]>([]);
  const [dedicatedIp, setDedicatedIp] = useState('');
  const [proxyUrl, setProxyUrl] = useState('');
  const [proxyOutboundIp, setProxyOutboundIp] = useState('');
  const [isDetectingProxyIp, setIsDetectingProxyIp] = useState(false);
  const [serverIp, setServerIp] = useState('');
  const [copiedIp, setCopiedIp] = useState(false);
  const [copiedTotp, setCopiedTotp] = useState(false);

  // Proxy Config Modal States
  const [isProxyModalOpen, setIsProxyModalOpen] = useState(false);
  const [proxyConfigIp, setProxyConfigIp] = useState('');
  const [proxyConfigHost, setProxyConfigHost] = useState('');
  const [proxyConfigPort, setProxyConfigPort] = useState('');
  const [proxyConfigUser, setProxyConfigUser] = useState('');
  const [proxyConfigPass, setProxyConfigPass] = useState('');
  const [isSavingProxy, setIsSavingProxy] = useState(false);

  // Test Stock Buy Modal States
  const [testOrderModalOpen, setTestOrderModalOpen] = useState(false);
  const [testSymbol, setTestSymbol] = useState('360ONE');
  const [testQty, setTestQty] = useState('1');
  const [testPrice, setTestPrice] = useState('');
  const [testOrderType, setTestOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [testTransactionType, setTestTransactionType] = useState<'BUY' | 'SELL'>('BUY');
  const [testProduct, setTestProduct] = useState<'MIS' | 'CNC'>('MIS');
  const [testExchange, setTestExchange] = useState('NSE');
  const [isSendingTestOrder, setIsSendingTestOrder] = useState(false);
  
  // Stock Search & Price Calculation States
  const [stockSuggestions, setStockSuggestions] = useState<string[]>([]);
  const [allStocksList, setAllStocksList] = useState<string[]>([]);
  const [showStockDropdown, setShowStockDropdown] = useState(false);
  const [liveLtp, setLiveLtp] = useState<number | null>(null);
  const [isFetchingLtp, setIsFetchingLtp] = useState(false);

  // Fetch stocks list on mount or when modal opens
  useEffect(() => {
    const fetchStockList = async () => {
      try {
        const res = await fetch('/api/stocks');
        const data = await res.json();
        if (data.stocks && Array.isArray(data.stocks)) {
          const syms = data.stocks.map((s: any) => s.symbol || s.tradingsymbol).filter(Boolean);
          setAllStocksList(Array.from(new Set(syms)));
        }
      } catch (e) { }
    };
    fetchStockList();
  }, []);

  // Fetch live LTP when testSymbol changes
  useEffect(() => {
    if (!testSymbol || !id || !testOrderModalOpen) return;
    const timer = setTimeout(async () => {
      try {
        setIsFetchingLtp(true);
        const res = await fetch(`/api/clients/${id}/test-order?symbol=${encodeURIComponent(testSymbol.trim())}&exchange=${testExchange}`);
        const data = await res.json();
        if (data.success && data.lastPrice) {
          setLiveLtp(data.lastPrice);
          if (testOrderType === 'MARKET' || !testPrice) {
            setTestPrice(String(data.lastPrice));
          }
        } else {
          setLiveLtp(null);
        }
      } catch (e) {
        setLiveLtp(null);
      } finally {
        setIsFetchingLtp(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [testSymbol, testExchange, id, testOrderModalOpen]);

  const handleSymbolInputChange = (val: string) => {
    const upper = val.toUpperCase();
    setTestSymbol(upper);
    if (upper.trim()) {
      const filtered = allStocksList.filter(s => s.toUpperCase().includes(upper.trim())).slice(0, 8);
      setStockSuggestions(filtered);
      setShowStockDropdown(true);
    } else {
      setStockSuggestions([]);
      setShowStockDropdown(false);
    }
  };

  const handleSelectStock = (sym: string) => {
    setTestSymbol(sym);
    setShowStockDropdown(false);
  };

  const handleSendTestOrder = async () => {
    if (!testSymbol || !testQty || Number(testQty) <= 0) {
      alert('Please enter valid symbol and quantity');
      return;
    }
    try {
      setIsSendingTestOrder(true);
      const response = await fetch(`/api/clients/${id}/test-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tradingsymbol: testSymbol.trim().toUpperCase(),
          quantity: Number(testQty),
          transaction_type: testTransactionType,
          order_type: testOrderType,
          price: testPrice ? Number(testPrice) : undefined,
          product: testProduct,
          exchange: testExchange,
        })
      });
      const data = await response.json();
      if (data.success) {
        setTestOrderModalOpen(false);
        setAlertModal({
          title: '✅ Order Placed Successfully',
          message: `Order ID: ${data.orderId}\nZerodha response: ${data.message || 'Order executed/sent'}`
        });
      } else {
        setAlertModal({
          title: '❌ Order Failed',
          message: data.error || 'Failed to place test order'
        });
      }
    } catch (err: any) {
      setAlertModal({
        title: '❌ Order Error',
        message: err.message || 'Something went wrong while placing test order'
      });
    } finally {
      setIsSendingTestOrder(false);
    }
  };

  // TOTP Display
  const [totpCode, setTotpCode] = useState('------');
  const [totpCountdown, setTotpCountdown] = useState(30);

  // UI Visibility States
  const [showPassword, setShowPassword] = useState(false);
  const [isRevealingPassword, setIsRevealingPassword] = useState(false);
  const [showApiSecret, setShowApiSecret] = useState(false);
  const [showZerodhaPassword, setShowZerodhaPassword] = useState(false);
  const [alertModal, setAlertModal] = useState<{ title: string; message: React.ReactNode; onConfirm?: () => void } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [copiedRedirectUrl, setCopiedRedirectUrl] = useState(false);
  const [copiedIps, setCopiedIps] = useState(false);

  useEffect(() => {
    const fetchClient = async () => {
      try {
        const res = await api.get(`${API_ENDPOINTS.CLIENTS}/${id}`);
        if (res.client) {
          const c = res.client;
          setName(c.user?.name || c.name || '');
          setEmail(c.user?.email || c.email || '');
          setMobile(c.user?.mobile || c.mobile || '');
          setUserId(c.user?.userId || c.userId || '');
          try {
            const passRes = await api.get(`/api/clients/${id}/reveal-password`);
            setPassword(passRes.success ? passRes.password || '' : '');
          } catch {
            setPassword('');
          }
          setZerodhaClientId(c.zerodhaClientId || '');
          setZerodhaApiKey(c.zerodhaApiKey || '');
          setZerodhaApiSecret(c.zerodhaApiSecret || '');
          setZerodhaPassword(c.zerodhaPassword || '');
          setZerodhaTotpSecret(c.zerodhaTotpSecret || '');
          setDedicatedIp(c.dedicatedIp || c.dedicated_ip || '');
          setProxyUrl(c.proxyUrl || c.proxy_url || '');
          setCapital(String(c.capital));
          setPerDayTradeAmount(c.perDayTradeAmount !== null && c.perDayTradeAmount !== undefined && Number(c.perDayTradeAmount) > 0 ? String(c.perDayTradeAmount) : '');
          setTradingStatus(c.tradingStatus);
          setAccessToken(c.accessToken || null);
          setProfile(res.profile || null);
          setMargins(res.margin || null);
          setPanNumber(c.panNumber || '');
          setAadhaarNumber(c.aadhaarNumber || '');
          setDob(c.dob || '');
          setKycStatus(c.kycStatus || 'pending');
          if (c.user) {
            if (c.user.isDeleted) setAccountStatus('deleted');
            else if (c.user.isBlocked) setAccountStatus('blocked');
            else setAccountStatus('active');
          } else {
            setAccountStatus('active');
          }
          setProductTypeId(c.productTypeId || '');
          setStrategyId(c.strategyId || '');
          if (c.assignments && Array.isArray(c.assignments)) {
            setSelectedStrategyIds(c.assignments.map((a: any) => a.strategyId));
          } else if (c.strategyId) {
            setSelectedStrategyIds([c.strategyId]);
          } else {
            setSelectedStrategyIds([]);
          }
        } else {
          setError('Failed to load client details');
        }
      } catch (err: any) {
        setError(err.message || 'Error fetching client details');
      } finally {
        setLoading(false);
      }
    };

    const fetchProductTypes = async () => {
      try {
        const res = await fetch('/api/admin/product-types');
        const data = await res.json();
        if (data.success && data.productTypes) {
          setProductTypes(data.productTypes);
        }
      } catch (err) {
        console.error('Failed to load product types:', err);
      }
    };

    const fetchStrategies = async () => {
      try {
        const res = await fetch('/api/admin/strategies');
        const data = await res.json();
        if (data.success && data.strategies) {
          setStrategies(data.strategies);
        }
      } catch (err) {
        console.error('Failed to load strategies:', err);
      }
    };

    const fetchPublicIp = async () => {
      try {
        const res = await fetch('/api/system/public-ip');
        const data = await res.json();
        if (data.success && data.ip) setServerIp(data.ip);
      } catch (err) {
        console.error('Failed to load server IP:', err);
      }
    };

    fetchClient();
    fetchProductTypes();
    fetchStrategies();
    fetchPublicIp();
  }, [id]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const success = urlParams.get('success');
      const err = urlParams.get('error');
      
      if (success === 'connected') {
        setAlertModal({
          title: 'Connected',
          message: 'Zerodha Kite Connect session established successfully!'
        });
        window.history.replaceState({}, document.title, window.location.pathname);
      } else if (err) {
        setAlertModal({
          title: 'Connection Failed',
          message: decodeURIComponent(err)
        });
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }
  }, [id]);

  // TOTP auto-refresh
  useEffect(() => {
    if (!zerodhaTotpSecret) {
      setTotpCode('------');
      return;
    }
    const update = async () => {
      try {
        const { generateClientTOTP, getTOTPCountdown } = await import('../../../../shared/services/totpClient');
        setTotpCode(await generateClientTOTP(zerodhaTotpSecret));
        setTotpCountdown(getTOTPCountdown());
      } catch { setTotpCode('------'); }
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [zerodhaTotpSecret]);

  // Real-time duplicate IP detection
  const duplicateClient = clients.find(c =>
    c.id !== id &&
    c.dedicatedIp &&
    dedicatedIp.trim() !== '' &&
    (c.dedicatedIp || '').trim() === dedicatedIp.trim()
  );
  const isDuplicateIp = !!duplicateClient;
  const duplicateClientName = duplicateClient ? (duplicateClient.user?.name || duplicateClient.name || duplicateClient.zerodhaClientId || 'another client') : '';

  const handleUpdateAccountStatus = async (newStatus: string) => {
    if (!window.confirm(`Are you sure you want to change account status to ${newStatus.toUpperCase()}?`)) {
      return;
    }
    
    try {
      const res = await fetch(`/api/admin/clients/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setAccountStatus(newStatus);
        setAlertModal({
          title: '✅ Success',
          message: data.message
        });
      } else {
        setAlertModal({
          title: '❌ Failed',
          message: data.error || 'Failed to update account status'
        });
      }
    } catch (err: any) {
      setAlertModal({
        title: '❌ Error',
        message: 'Internal server error while updating status'
      });
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isDuplicateIp) {
      setAlertModal({
        title: 'Duplicate Static IP Error',
        message: `Static IP "${dedicatedIp.trim()}" is already assigned to client "${duplicateClientName}". Each client must have a unique static IP address.`
      });
      return;
    }

    setIsSaving(true);

    try {
      const success = await updateClient(id, {
        name,
        email,
        mobile,
        userId,
        password,
        zerodhaClientId,
        zerodhaApiKey,
        zerodhaApiSecret,
        zerodhaPassword,
        zerodhaTotpSecret,
        dedicatedIp: dedicatedIp ? dedicatedIp.trim() : null,
        proxyUrl: proxyUrl ? proxyUrl.trim() : null,
        capital: Number(capital),
        perDayTradeAmount: perDayTradeAmount && Number(perDayTradeAmount) > 0 ? Number(perDayTradeAmount) : null,
        tradingStatus,
        panNumber,
        aadhaarNumber,
        dob,
        kycStatus,
        productTypeId: productTypeId || null,
        strategyIds: selectedStrategyIds,
      });

      if (success) {
        setAlertModal({
          title: 'Success',
          message: 'Client details updated successfully!',
          onConfirm: () => router.push(APP_ROUTES.ADMIN_CLIENTS)
        });
      } else {
        setAlertModal({
          title: 'Error',
          message: 'Failed to update client details'
        });
      }
    } catch (err: any) {
      setAlertModal({
        title: 'Error',
        message: err.message || 'Error updating client details'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveProxyConfig = async (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    
    let combinedUrl = '';
    
    if (proxyConfigHost || proxyConfigPort || proxyConfigUser || proxyConfigPass) {
      const userPassPart = (proxyConfigUser || proxyConfigPass) 
        ? `${encodeURIComponent(proxyConfigUser)}:${encodeURIComponent(proxyConfigPass)}@` 
        : '';
      const hostPart = proxyConfigHost || '';
      const portPart = proxyConfigPort ? `:${proxyConfigPort}` : '';
      
      combinedUrl = `http://${userPassPart}${hostPart}${portPart}`;
    }
    
    setDedicatedIp(proxyConfigIp);
    setProxyUrl(combinedUrl);
    
    setIsSavingProxy(true);
    
    try {
      const updateData = {
        name, email, userId, password, zerodhaClientId,
        zerodhaApiKey, zerodhaApiSecret, zerodhaPassword, zerodhaTotpSecret,
        dedicatedIp: proxyConfigIp ? proxyConfigIp.trim() : null,
        proxyUrl: combinedUrl ? combinedUrl.trim() : null,
        capital: Number(capital),
        perDayTradeAmount: perDayTradeAmount && Number(perDayTradeAmount) > 0 ? Number(perDayTradeAmount) : null,
        tradingStatus, panNumber, aadhaarNumber, dob, kycStatus,
        productTypeId: productTypeId || null,
        strategyIds: selectedStrategyIds,
      };
      
      const res = await api.put(`${API_ENDPOINTS.CLIENTS}/${id}`, updateData);
      
      if (res.success) {
        // Also update the context to keep it in sync
        await updateClient(id, updateData);
        setAlertModal({
          title: 'Success',
          message: 'Proxy configuration saved successfully to Database!'
        });
        setIsProxyModalOpen(false);
      } else {
        setAlertModal({ title: 'Error', message: res.error || 'Failed to save proxy configuration' });
      }
    } catch (err: any) {
      setAlertModal({ title: 'Error', message: err.message || 'Error saving proxy configuration' });
    } finally {
      setIsSavingProxy(false);
    }
  };

  const showSetupGuide = (shouldConnect: boolean = false) => {
    const redirectUrl = typeof window !== 'undefined' 
      ? `${window.location.origin}${API_ENDPOINTS.CALLBACK_ZERODHA}` 
      : '';

    const guideContent = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', lineHeight: '1.6' }}>
        <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
          Follow these steps to connect your Zerodha Kite API:
        </p>
        <ol style={{ fontSize: '13px', color: 'var(--text-body)', paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <li>
            <strong>Configure Redirect URL:</strong> Open the <a href="https://developers.kite.trade/" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'underline' }}>Kite Developer Console</a>, edit your app settings, and paste this Redirect URL:
            <div style={{ margin: '6px 0', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <div style={{ flex: 1, padding: '8px 12px', backgroundColor: 'var(--surface)', borderRadius: '6px', fontFamily: 'monospace', fontSize: '12px', color: 'var(--text-heading)', border: '1px solid var(--border-color)', wordBreak: 'break-all' }}>
                {redirectUrl}
              </div>
              <button 
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(redirectUrl);
                  setCopiedRedirectUrl(true);
                  setTimeout(() => setCopiedRedirectUrl(false), 2000);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '8px 12px',
                  backgroundColor: copiedRedirectUrl ? 'var(--success, #10b981)' : 'var(--primary)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  whiteSpace: 'nowrap',
                  height: '34px'
                }}
              >
                {copiedRedirectUrl ? <Check size={14} /> : <Copy size={14} />}
                {copiedRedirectUrl ? 'Copied' : 'Copy'}
              </button>
            </div>
          </li>
          <li>
            <strong>IP Whitelist (For Auto-Login):</strong> Go to your <a href="https://developers.kite.trade/profile" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'underline' }}>Kite Profile Page</a>, scroll to the **IP Whitelist** section, and add these server IPs (one per line):
            <div style={{ margin: '6px 0', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <div style={{ flex: 1, padding: '8px 12px', backgroundColor: 'var(--surface)', borderRadius: '6px', fontFamily: 'monospace', fontSize: '12px', color: 'var(--text-heading)', border: '1px solid var(--border-color)', whiteSpace: 'pre-line' }}>
                93.127.173.164{"\n"}91.108.106.136
              </div>
              <button 
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText("93.127.173.164\n91.108.106.136");
                  setCopiedIps(true);
                  setTimeout(() => setCopiedIps(false), 2000);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '8px 12px',
                  backgroundColor: copiedIps ? 'var(--success, #10b981)' : 'var(--primary)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  whiteSpace: 'nowrap',
                  height: '34px'
                }}
              >
                {copiedIps ? <Check size={14} /> : <Copy size={14} />}
                {copiedIps ? 'Copied' : 'Copy'}
              </button>
            </div>
          </li>
          <li>
            <strong>Save API Credentials:</strong> Enter the <strong>Kite API Key</strong> and <strong>Kite API Secret</strong> in the form below and click <strong>Save & Update Client</strong>.
          </li>
          <li>
            <strong>Authenticate:</strong> Proceed to connect to your Zerodha account.
          </li>
          <li>
            <strong>OTP & TOTP:</strong> Enter your Zerodha credentials. For the OTP, enter the TOTP/2FA code from your <strong>Kite Mobile App</strong> or <strong>Google Authenticator</strong>.
          </li>
          <li>
            <strong>Auto-Login Setup (Recommended):</strong> Go to your Zerodha Account &gt; Settings &gt; Password &amp; Security &gt; Enable/Regenerate 2FA TOTP. Copy the raw alphanumeric Secret Key (below the QR code) and paste it into the <strong>Zerodha TOTP Secret</strong> field in the client settings. This enables fully automated daily token refresh!
          </li>
          <li>
            <strong>Success:</strong> Upon successful login, Zerodha will redirect you back here automatically and exchange the token!
          </li>
        </ol>
        {shouldConnect && (
          <p style={{ marginTop: '8px', color: 'var(--danger)', fontWeight: 600, fontSize: '13px' }}>
            ⚠️ Have you configured the Redirect URL in the developer console? If yes, click Confirm to proceed to Zerodha login.
          </p>
        )}
      </div>
    );

    const apiToUse = zerodhaApiKey;
    if (shouldConnect) {
      if (!apiToUse) {
        setAlertModal({
          title: 'Missing Credentials',
          message: 'Client Kite API Key is missing. Please enter the client\'s Kite API Key first.'
        });
        return;
      }
      setAlertModal({
        title: 'How to Connect Zerodha Kite API (Setup Guide)',
        message: guideContent,
        onConfirm: () => {
          window.location.href = KiteClient.getLoginUrl(apiToUse, id);
        }
      });
    } else {
      setAlertModal({
        title: 'How to Connect Zerodha Kite API (Setup Guide)',
        message: guideContent
      });
    }
  };

  const showFieldInfo = (field: string) => {
    let title = '';
    let message: React.ReactNode = null;

    switch (field) {
      case 'clientId':
        title = 'Zerodha Client ID';
        message = (
          <div style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
            <p><strong>What is this:</strong> Your Zerodha Kite username / login ID.</p>
            <p style={{ marginTop: '8px' }}><strong>Where to find it:</strong></p>
            <ol style={{ paddingLeft: '20px', marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <li>Open your Kite Mobile App or visit <a href="https://kite.zerodha.com" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'underline' }}>kite.zerodha.com</a>.</li>
              <li>Your 6-character login ID (e.g. <code>RZJ500</code>) is your Client ID.</li>
            </ol>
          </div>
        );
        break;
      case 'apiKey':
        title = 'Kite API Key';
        message = (
          <div style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
            <p><strong>What is this:</strong> A unique key provided by Zerodha Developer console to link your app.</p>
            <p style={{ marginTop: '8px' }}><strong>Where to find it:</strong></p>
            <ol style={{ paddingLeft: '20px', marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <li>Login to the <a href="https://developers.kite.trade/" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'underline' }}>Kite Developer Console</a>.</li>
              <li>Create a developer app if you haven't already.</li>
              <li>Go to your app details, and copy the <strong>API Key</strong>.</li>
            </ol>
          </div>
        );
        break;
      case 'apiSecret':
        title = 'Kite API Secret';
        message = (
          <div style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
            <p><strong>What is this:</strong> A private secret key used to secure communications with the Kite API.</p>
            <p style={{ marginTop: '8px' }}><strong>Where to find it:</strong></p>
            <ol style={{ paddingLeft: '20px', marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <li>Login to the <a href="https://developers.kite.trade/" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'underline' }}>Kite Developer Console</a>.</li>
              <li>Open your app details page.</li>
              <li>Click show under <strong>API Secret</strong> to view and copy it.</li>
            </ol>
          </div>
        );
        break;
      case 'password':
        title = 'Zerodha Password';
        message = (
          <div style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
            <p><strong>What is this:</strong> The login password of your Zerodha account.</p>
            <p style={{ marginTop: '8px' }}><strong>Where to find it:</strong></p>
            <p style={{ marginTop: '6px' }}>This is the same password you use when logging into the <a href="https://kite.zerodha.com" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'underline' }}>Kite website</a> or Kite mobile app.</p>
          </div>
        );
        break;
      case 'totp':
        title = 'Zerodha TOTP Secret';
        message = (
          <div style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
            <p><strong>What is this:</strong> The 2FA/TOTP setup key that allows the server to generate 6-digit TOTP codes automatically.</p>
            <p style={{ marginTop: '8px' }}><strong>Where to find it:</strong></p>
            <ol style={{ paddingLeft: '20px', marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <li>Go to <a href="https://kite.zerodha.com" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'underline' }}>Kite</a>, log in, and click on your Profile &rarr; <strong>My Profile / Settings</strong>.</li>
              <li>Click on <strong>Password & Security</strong>.</li>
              <li>Click <strong>Enable 2FA TOTP</strong> (or click "Method to enable TOTP").</li>
              <li>You will see a QR Code and a text link saying <strong>"Can't scan? Copy the key"</strong>.</li>
              <li>Copy that secret key (e.g. <code>JBSWY3DPEHPK3PXP</code>) and paste it here.</li>
            </ol>
          </div>
        );
        break;
      default:
        break;
    }

    if (title && message) {
      setAlertModal({ title, message });
    }
  };

  const handleSimulateConnection = async (connect: boolean) => {
    if (connect && tradingStatus !== 'active') {
      setAlertModal({
        title: 'Status Inactive',
        message: 'This client cannot be connected to Zerodha because their Trading Status is currently set to Inactive. Please activate the client first.'
      });
      return;
    }

    const apiToUse = zerodhaApiKey;
    if (connect) {
      if (!apiToUse) {
        setAlertModal({
          title: 'Missing Credentials',
          message: 'Client Kite API Key is missing. Please enter the client\'s Kite API Key first.'
        });
        return;
      }

      if (zerodhaTotpSecret) {
        setAlertModal({
          title: 'Auto-Login in Progress',
          message: 'Connecting to Zerodha using Auto-Login...',
        });
        try {
          const res = await api.post(`${API_ENDPOINTS.CLIENTS}/${id}/autologin`, {}).catch(err => {
            return { success: false, error: err.message || 'Auto-login failed' };
          });
          if (res.success) {
            setAlertModal({
              title: 'Connected',
              message: 'Zerodha Kite Connect session established successfully via Auto-Login!',
              onConfirm: () => window.location.reload()
            });
          } else {
            setAlertModal({
              title: 'Auto-Login Failed',
              message: (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <p>{res.error || 'Failed to auto-login.'}</p>
                  <p style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--text-heading)', marginTop: '4px' }}>
                    Would you like to log in manually instead?
                  </p>
                </div>
              ),
              onConfirm: () => {
                window.location.href = KiteClient.getLoginUrl(apiToUse, id);
              }
            });
          }
        } catch (err: any) {
          setAlertModal({
            title: 'Auto-Login Error',
            message: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <p>{err.message || 'Error occurred during auto-login.'}</p>
                <p style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--text-heading)', marginTop: '4px' }}>
                  Would you like to log in manually instead?
                </p>
              </div>
            ),
            onConfirm: () => {
              window.location.href = KiteClient.getLoginUrl(apiToUse, id);
            }
          });
        }
      } else {
        setAlertModal({
          title: 'Manual Login',
          message: 'You have not configured a Zerodha TOTP Secret for Auto-Login. Do you want to connect manually via the standard Zerodha login page?',
          onConfirm: () => {
            window.location.href = KiteClient.getLoginUrl(apiToUse, id);
          }
        });
      }
    } else {
      setAlertModal({
        title: 'Disconnect Zerodha',
        message: 'Are you sure you want to disconnect this client\'s Zerodha session?',
        onConfirm: async () => {
          setIsDisconnecting(true);
          try {
            const success = await updateClient(id, { accessToken: null });
            if (success) {
              setAccessToken(null);
              setProfile(null);
              setMargins(null);
              setAlertModal({
                title: 'Success',
                message: 'Zerodha session disconnected.'
              });
            } else {
              setAlertModal({
                title: 'Error',
                message: 'Failed to disconnect session'
              });
            }
          } catch (err: any) {
            setAlertModal({
              title: 'Error',
              message: 'Error updating connection: ' + err.message
            });
          } finally {
            setIsDisconnecting(false);
          }
        }
      });
    }
  };

  if (loading && !name) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '300px', gap: '16px' }}>
        <div className="live-dot" style={{ width: '16px', height: '16px', backgroundColor: 'var(--primary)' }}></div>
        <div style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: '15px' }}>Loading client details...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: '48px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
        <div style={{ padding: '16px', borderRadius: '50%', backgroundColor: 'var(--danger-light)', color: 'var(--danger)' }}>
          <Shield size={36} />
        </div>
        <div>
          <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '8px' }}>Error Loading Details</h3>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '400px', margin: '0 auto' }}>{error}</p>
        </div>
        <Button onClick={() => router.push(APP_ROUTES.ADMIN_CLIENTS)} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ArrowLeft size={16} /> Back to Clients
        </Button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '28px', maxWidth: '1200px', margin: '0 auto' }}>
      <style>{`
        .client-details-grid {
          display: grid;
          grid-template-columns: 340px 1fr;
          gap: 28px;
          align-items: start;
        }
        @media (max-width: 992px) {
          .client-details-grid {
            grid-template-columns: 1fr;
            gap: 24px;
          }
        }
        .form-grid-2 {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 20px;
        }
        @media (max-width: 600px) {
          .form-grid-2 {
            grid-template-columns: 1fr;
            gap: 16px;
          }
        }
        .form-group {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .form-label {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 11.5px;
          font-weight: 600;
          color: var(--text-muted);
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }
        .premium-input-wrapper {
          position: relative;
          display: flex;
          align-items: center;
          width: 100%;
        }
        .premium-input-icon {
          position: absolute;
          left: 14px;
          color: var(--text-subtle);
          pointer-events: none;
          transition: color 0.2s ease;
        }
        .premium-input {
          width: 100% !important;
          height: 42px !important;
          padding: 10px 14px 10px 42px !important;
          border-radius: 8px !important;
          border: 1px solid var(--border-color) !important;
          background-color: var(--bg-white) !important;
          color: var(--text-heading) !important;
          font-size: 13.5px !important;
          outline: none !important;
          transition: all 0.2s ease !important;
        }
        .premium-input:focus {
          border-color: var(--primary) !important;
          box-shadow: 0 0 0 3px var(--primary-light) !important;
        }
        .premium-input-wrapper:focus-within .premium-input-icon {
          color: var(--primary);
        }
        .avatar-glow {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 72px;
          height: 72px;
          border-radius: 50%;
          background: linear-gradient(135deg, var(--primary) 0%, var(--primary-dark) 100%);
          color: white;
          font-size: 24px;
          font-weight: 700;
          box-shadow: 0 0 16px rgba(18, 82, 171, 0.25);
          margin-bottom: 14px;
          border: 2px solid rgba(255, 255, 255, 0.1);
        }
        .info-pill {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 8px 14px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 500;
          color: var(--text-body);
          background-color: var(--surface);
          border: 1px solid var(--border-light);
          width: 100%;
          justify-content: space-between;
        }
        .btn-connect-kite {
          padding: 8px 16px;
          font-size: 12px;
          font-weight: 600;
          background: linear-gradient(135deg, var(--accent) 0%, var(--accent-dark) 100%);
          color: white;
          border: none;
          box-shadow: var(--shadow-green);
        }
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>

      {/* Breadcrumb Navigation & Back Controls */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-muted)' }}>
          <span style={{ cursor: 'pointer' }} onClick={() => router.push(APP_ROUTES.ADMIN_CLIENTS)}>Clients</span>
          <ChevronRight size={14} />
          <span style={{ color: 'var(--text-heading)', fontWeight: 500 }}>{name}</span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '26px', fontWeight: 800, color: 'var(--text-heading)', fontFamily: 'var(--font-title)', letterSpacing: '-0.5px', margin: 0 }}>
              {name}
            </h1>
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 12px',
              borderRadius: '12px',
              fontSize: '12px',
              fontWeight: 600,
              textTransform: 'capitalize',
              backgroundColor: tradingStatus === 'active' ? 'var(--accent-light)' : 'var(--border-light)',
              color: tradingStatus === 'active' ? 'var(--accent-dark)' : 'var(--text-muted)',
              border: `1px solid ${tradingStatus === 'active' ? 'rgba(16, 185, 129, 0.2)' : 'var(--border)'}`
            }}>
              <span style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                backgroundColor: tradingStatus === 'active' ? 'var(--accent)' : 'var(--text-subtle)',
                display: 'inline-block'
              }} />
              {tradingStatus}
            </span>
            
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 12px',
              borderRadius: '12px',
              fontSize: '12px',
              fontWeight: 600,
              backgroundColor: accessToken ? 'rgba(14, 165, 233, 0.08)' : 'rgba(239, 68, 68, 0.08)',
              color: accessToken ? 'var(--primary)' : 'var(--danger)',
              border: `1px solid ${accessToken ? 'rgba(14, 165, 233, 0.2)' : 'rgba(239, 68, 68, 0.2)'}`
            }}>
              {accessToken ? 'Kite Session Live' : 'Kite Session Expired'}
            </span>

            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 12px',
              borderRadius: '12px',
              fontSize: '12px',
              fontWeight: 600,
              textTransform: 'capitalize',
              backgroundColor: accountStatus === 'active' ? 'var(--success-light, #dcfce7)' : 'var(--danger-light, #fee2e2)',
              color: accountStatus === 'active' ? 'var(--success-dark, #166534)' : 'var(--danger-dark, #991b1b)',
              border: `1px solid ${accountStatus === 'active' ? '#86efac' : '#fca5a5'}`
            }}>
              {accountStatus === 'active' ? <Check size={12}/> : <Lock size={12}/>}
              Account {accountStatus}
            </span>
          </div>
          <div>
            {accessToken ? (
              <Button 
                type="button" 
                variant="danger" 
                onClick={() => handleSimulateConnection(false)} 
                disabled={isDisconnecting}
                style={{ padding: '10px 20px', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                {isDisconnecting ? (
                  <>
                    <span style={{
                      width: '12px',
                      height: '12px',
                      border: '2px solid rgba(255,255,255,0.3)',
                      borderTopColor: 'white',
                      borderRadius: '50%',
                      display: 'inline-block',
                      animation: 'spin 0.8s linear infinite'
                    }} />
                    Disconnecting...
                  </>
                ) : (
                  'Disconnect Zerodha'
                )}
              </Button>
            ) : (
              <Button 
                type="button" 
                onClick={() => handleSimulateConnection(true)} 
                className="btn-connect-kite"
                style={{ borderRadius: '8px', padding: '10px 20px', fontSize: '13px', fontWeight: 600 }}
              >
                Connect Zerodha
              </Button>
            )}
          </div>
        </div>

        <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginTop: '-4px' }}>
          View credentials, adjust capital limits, and manage connected Kite API secrets.
        </p>
      </div>

      <form onSubmit={handleUpdate} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className="client-details-grid">
          {/* Left Column: Profile Card & KYC details */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <Card style={{ display: 'flex', flexDirection: 'column', padding: '16px', alignItems: 'center', textAlign: 'center' }}>
              <div className="avatar-glow">
                {name ? name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) : 'CL'}
              </div>
              <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-heading)', fontFamily: 'var(--font-title)', marginBottom: '2px' }}>
                {name || 'Client Profile'}
              </h3>
              <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginBottom: mobile ? '4px' : '10px', wordBreak: 'break-all' }}>
                {email || 'No email configured'}
              </p>
              {mobile && (
                <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginBottom: '10px' }}>
                  📱 {mobile}
                </p>
              )}
              
              <div style={{ width: '100%', height: '1px', backgroundColor: 'var(--border-light)', marginBottom: '18px' }} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%', textAlign: 'left' }}>
                <div className="info-pill">
                  <span style={{ color: 'var(--text-muted)', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase' }}>Trading Account</span>
                  <span style={{ fontWeight: 600, fontSize: '12px', textTransform: 'capitalize', color: tradingStatus === 'active' ? 'var(--accent-dark)' : 'var(--text-muted)' }}>
                    {tradingStatus}
                  </span>
                </div>
                
                <div className="info-pill">
                  <span style={{ color: 'var(--text-muted)', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase' }}>Allocated Capital</span>
                  <span style={{ fontWeight: 700, fontSize: '13px', color: capital === '-1' ? 'var(--accent)' : 'var(--primary)' }}>
                    {capital === '-1' ? 'Live Balance' : `₹${Number(capital || 0).toLocaleString('en-IN')}`}
                  </span>
                </div>

                <div className="info-pill">
                  <span style={{ color: 'var(--text-muted)', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase' }}>Per Day Trade Amount</span>
                  <span style={{ fontWeight: 600, fontSize: '12px', color: perDayTradeAmount && Number(perDayTradeAmount) > 0 ? 'var(--primary)' : 'var(--text-muted)' }}>
                    {perDayTradeAmount && Number(perDayTradeAmount) > 0 ? `₹${Number(perDayTradeAmount).toLocaleString('en-IN')}` : 'Not Set'}
                  </span>
                </div>

                <div className="info-pill">
                  <span style={{ color: 'var(--text-muted)', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase' }}>API Status</span>
                  <span style={{ fontWeight: 600, fontSize: '12px', color: accessToken ? 'var(--accent)' : 'var(--danger)' }}>
                    {accessToken ? 'Connected' : 'Disconnected'}
                  </span>
                </div>

                <Button 
                  type="button" 
                  onClick={() => router.push(`/admin/clients/${id}/performance`)}
                  style={{ 
                    marginTop: '12px',
                    width: '100%',
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    gap: '8px',
                    fontSize: '13px', 
                    fontWeight: 600,
                    background: 'none',
                    border: '1.5px solid var(--primary)',
                    color: 'var(--primary)',
                    borderRadius: '8px',
                    height: '40px'
                  }}
                >
                  <TrendingUp size={14} /> View Performance
                </Button>

                <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {accountStatus === 'active' ? (
                    <Button type="button" variant="danger" style={{ width: '100%', fontSize: '13px' }} onClick={() => handleUpdateAccountStatus('blocked')}>
                      <Lock size={14} style={{ marginRight: 6 }}/> Block Account
                    </Button>
                  ) : (
                    <Button type="button" variant="success" style={{ width: '100%', fontSize: '13px' }} onClick={() => handleUpdateAccountStatus('active')}>
                      <Check size={14} style={{ marginRight: 6 }}/> {accountStatus === 'deleted' ? 'Restore Account' : 'Unblock Account'}
                    </Button>
                  )}
                  {accountStatus !== 'deleted' && (
                    <Button type="button" variant="secondary" style={{ width: '100%', fontSize: '13px', color: 'var(--danger)', borderColor: 'var(--danger)', background: 'transparent' }} onClick={() => handleUpdateAccountStatus('deleted')}>
                      Soft Delete Account
                    </Button>
                  )}
                </div>
              </div>
            </Card>

            {/* KYC Card under Profile Overview */}
            <Card style={{ padding: '16px' }}>
              <h4 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-title)' }}>
                <Shield size={16} color="var(--primary)" /> KYC & Verification
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="form-group">
                  <label className="form-label">PAN Number</label>
                  <input 
                    type="text" 
                    value={panNumber} 
                    onChange={(e) => setPanNumber(e.target.value)} 
                    placeholder="e.g. ABCDE1234F"
                    style={{ width: '100%', height: '40px', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-color)', outline: 'none', fontSize: '13px', backgroundColor: 'var(--bg-white)', color: 'var(--text-heading)' }}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Aadhaar Number</label>
                  <input 
                    type="text" 
                    value={aadhaarNumber} 
                    onChange={(e) => setAadhaarNumber(e.target.value)} 
                    placeholder="e.g. XXXX XXXX 1234"
                    style={{ width: '100%', height: '40px', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-color)', outline: 'none', fontSize: '13px', backgroundColor: 'var(--bg-white)', color: 'var(--text-heading)' }}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Date of Birth</label>
                  <input 
                    type="text" 
                    value={dob} 
                    onChange={(e) => setDob(e.target.value)} 
                    placeholder="e.g. 15 Jan 1990"
                    style={{ width: '100%', height: '40px', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-color)', outline: 'none', fontSize: '13px', backgroundColor: 'var(--bg-white)', color: 'var(--text-heading)' }}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">KYC Status</label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <select
                      value={kycStatus}
                      onChange={(e) => setKycStatus(e.target.value)}
                      className={`kyc-status-select-${kycStatus}`}
                      style={{ 
                        width: '100%', 
                        height: '40px', 
                        padding: '10px 36px 10px 14px', 
                        borderRadius: '8px', 
                        outline: 'none',
                        fontSize: '13px',
                        cursor: 'pointer',
                        fontWeight: 600
                      }}
                    >
                      <option value="pending" style={{ color: 'var(--text-body)', backgroundColor: 'var(--bg-white)' }}>Pending</option>
                      <option value="verified" style={{ color: 'var(--accent)', backgroundColor: 'var(--bg-white)' }}>Verified</option>
                      <option value="failed" style={{ color: 'var(--danger)', backgroundColor: 'var(--bg-white)' }}>Failed</option>
                    </select>
                  </div>
                </div>
              </div>
            </Card>
          </div>

          {/* Right Column: Main Config and Credentials Info */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Account Info details */}
            <Card style={{ padding: '16px 20px' }}>
              <h4 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-title)' }}>
                <User size={18} color="var(--primary)" /> Account Credentials & Settings
              </h4>
              <div className="form-grid-2">
                <div className="form-group">
                  <label className="form-label">Full Name</label>
                  <div className="premium-input-wrapper">
                    <User size={15} className="premium-input-icon" />
                    <input 
                      type="text" 
                      required 
                      value={name} 
                      onChange={(e) => setName(e.target.value)} 
                      className="premium-input"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <div className="premium-input-wrapper">
                    <Mail size={15} className="premium-input-icon" />
                    <input 
                      type="email" 
                      required 
                      value={email} 
                      onChange={(e) => setEmail(e.target.value)} 
                      className="premium-input"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Mobile Number</label>
                  <div className="premium-input-wrapper">
                    <User size={15} className="premium-input-icon" />
                    <input 
                      type="tel" 
                      value={mobile} 
                      onChange={(e) => setMobile(e.target.value)} 
                      placeholder="10-digit Mobile Number"
                      className="premium-input"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Login User ID</label>
                  <div className="premium-input-wrapper">
                    <User size={15} className="premium-input-icon" />
                    <input 
                      type="text" 
                      required 
                      value={userId} 
                      onChange={(e) => setUserId(e.target.value)} 
                      className="premium-input"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Login Password</label>
                  <div className="premium-input-wrapper">
                    <Lock size={15} className="premium-input-icon" />
                    <input 
                      type={showPassword ? 'text' : 'password'} 
                      placeholder="Leave blank to keep current"
                      value={password} 
                      onChange={(e) => setPassword(e.target.value)} 
                      className="premium-input"
                      style={{ paddingRight: '40px !important' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      style={{
                        position: 'absolute',
                        right: '12px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: 'var(--text-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </div>
            </Card>

            {/* API Config details */}
            <Card style={{ padding: '16px 20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '12px' }}>
                <h4 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)', display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-title)' }}>
                  <Server size={18} color="var(--primary)" /> Zerodha API Secrets & Setup
                  <button 
                    type="button" 
                    title="View Setup Guide"
                    onClick={() => showSetupGuide(false)}
                    style={{ 
                      background: 'none', 
                      border: 'none', 
                      padding: 0, 
                      margin: 0, 
                      cursor: 'pointer', 
                      color: 'var(--primary)', 
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: 0.85
                    }}
                  >
                    <Info size={15} />
                  </button>
                </h4>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div className="form-grid-2">
                  <div className="form-group">
                    <label className="form-label">
                      Zerodha Client ID *
                      <button 
                        type="button" 
                        onClick={() => showFieldInfo('clientId')}
                        title="Click to see where to find Client ID"
                        style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center' }}
                      >
                        <Info size={12} />
                      </button>
                    </label>
                    <div className="premium-input-wrapper">
                      <User size={15} className="premium-input-icon" />
                      <input 
                        type="text" 
                        required 
                        value={zerodhaClientId} 
                        onChange={(e) => setZerodhaClientId(e.target.value)} 
                        className="premium-input"
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Kite API Key (Optional)
                      <button 
                        type="button" 
                        onClick={() => showFieldInfo('apiKey')}
                        title="Click to see where to find API Key"
                        style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center' }}
                      >
                        <Info size={12} />
                      </button>
                    </label>
                    <div className="premium-input-wrapper">
                      <Key size={15} className="premium-input-icon" />
                      <input 
                        type="text" 
                        value={zerodhaApiKey} 
                        onChange={(e) => setZerodhaApiKey(e.target.value)} 
                        className="premium-input"
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Kite API Secret (Optional)
                      <button 
                        type="button" 
                        onClick={() => showFieldInfo('apiSecret')}
                        title="Click to see where to find API Secret"
                        style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center' }}
                      >
                        <Info size={12} />
                      </button>
                    </label>
                    <div className="premium-input-wrapper">
                      <Lock size={15} className="premium-input-icon" />
                      <input 
                        type={showApiSecret ? 'text' : 'password'} 
                        value={zerodhaApiSecret} 
                        onChange={(e) => setZerodhaApiSecret(e.target.value)} 
                        className="premium-input"
                        style={{ paddingRight: '40px !important' }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiSecret(!showApiSecret)}
                        style={{
                          position: 'absolute',
                          right: '12px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: 'var(--text-subtle)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        {showApiSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Zerodha Password (for Auto-Login) *
                      <button 
                        type="button" 
                        onClick={() => showFieldInfo('password')}
                        title="Click to see where to find Zerodha Password"
                        style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center' }}
                      >
                        <Info size={12} />
                      </button>
                    </label>
                    <div className="premium-input-wrapper">
                      <Lock size={15} className="premium-input-icon" />
                      <input 
                        type={showZerodhaPassword ? 'text' : 'password'} 
                        value={zerodhaPassword} 
                        onChange={(e) => setZerodhaPassword(e.target.value)} 
                        placeholder="Zerodha Password"
                        className="premium-input"
                        style={{ paddingRight: '40px !important' }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowZerodhaPassword(!showZerodhaPassword)}
                        style={{
                          position: 'absolute',
                          right: '12px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: 'var(--text-subtle)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        {showZerodhaPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">
                    Zerodha TOTP Secret (for Auto-Login) *
                    <button 
                      type="button" 
                      onClick={() => showFieldInfo('totp')}
                      title="Click to see where to find Zerodha TOTP Secret"
                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center' }}
                    >
                      <Info size={12} />
                    </button>
                  </label>
                  <div className="premium-input-wrapper">
                    <Key size={15} className="premium-input-icon" />
                    <input 
                      type="text" 
                      value={zerodhaTotpSecret} 
                      onChange={(e) => setZerodhaTotpSecret(e.target.value)} 
                      placeholder="e.g. JBSWY3DPEHPK3PXP"
                      className="premium-input"
                    />
                  </div>
                  {zerodhaTotpSecret && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '8px', padding: '8px 12px', borderRadius: '8px', backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}>
                      <div style={{ fontFamily: 'monospace', fontSize: '22px', fontWeight: 700, letterSpacing: '4px', color: 'var(--primary)' }}>
                        {totpCode}
                      </div>
                      <div style={{ width: '28px', height: '28px', borderRadius: '50%', border: '2px solid var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700, color: 'var(--primary)' }}>
                        {totpCountdown}
                      </div>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {totpCode === '------' ? 'Invalid TOTP Secret' : 'Current TOTP — match this with your phone app'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (totpCode && totpCode !== '------') {
                            navigator.clipboard.writeText(totpCode);
                            setCopiedTotp(true);
                            setTimeout(() => setCopiedTotp(false), 2000);
                          }
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '28px',
                          height: '28px',
                          borderRadius: '6px',
                          border: 'none',
                          backgroundColor: copiedTotp ? 'var(--success, #10b981)' : 'var(--surface-hover)',
                          color: copiedTotp ? 'white' : 'var(--text-muted)',
                          cursor: totpCode === '------' ? 'not-allowed' : 'pointer',
                          transition: 'all 0.2s ease',
                          marginLeft: 'auto'
                        }}
                        title="Copy TOTP"
                      >
                        {copiedTotp ? <Check size={14} /> : <Copy size={14} />}
                      </button>
                    </div>
                  )}
                </div>

                <div className="form-grid-2">
                  <div className="form-group">
                    <label className="form-label">Allocated Capital (INR)</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div className="premium-input-wrapper" style={{ flex: 1, marginBottom: 0 }}>
                        <Coins size={15} className="premium-input-icon" />
                        <input 
                          type="number" 
                          required 
                          value={capital} 
                          onChange={(e) => setCapital(e.target.value)} 
                          className="premium-input"
                          style={capital === '-1' ? { color: '#10b981', borderColor: 'rgba(16,185,129,0.3)' } : {}}
                        />
                      </div>
                      {capital === '-1' && (
                        <span style={{ color: '#10b981', fontSize: '11px', fontWeight: 600, whiteSpace: 'nowrap' }}>Live Balance</span>
                      )}
                    </div>
                  </div>
                  
                  <div className="form-group">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                      <label className="form-label" style={{ marginBottom: 0 }}>Per Day Trade Amount (INR)</label>
                      <button
                        type="button"
                        onClick={() => setAlertModal({
                          title: 'ℹ️ Per Day Trade Amount',
                          message: 'Per Day Trade Amount sets the daily trade allocation limit for this client.'
                        })}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          color: 'var(--primary)',
                          borderRadius: '50%'
                        }}
                        title="What is Per Day Trade Amount?"
                      >
                        <Info size={15} />
                      </button>
                    </div>
                    <div className="premium-input-wrapper">
                      <Coins size={15} className="premium-input-icon" />
                      <input 
                        type="number" 
                        value={perDayTradeAmount} 
                        onChange={(e) => setPerDayTradeAmount(e.target.value)} 
                        placeholder="e.g. 50000"
                        className="premium-input"
                      />
                    </div>
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="form-group">
                    <label className="form-label">Trading Status</label>
                    <div className="premium-input-wrapper">
                      <Activity size={15} className="premium-input-icon" style={{ zIndex: 5 }} />
                      <select
                        value={tradingStatus}
                        onChange={(e) => setTradingStatus(e.target.value)}
                        style={{ 
                          width: '100%', 
                          height: '42px',
                          padding: '10px 36px 10px 40px', 
                          borderRadius: '8px', 
                          border: '1px solid var(--border-color)', 
                          outline: 'none',
                          cursor: 'pointer',
                          backgroundColor: 'var(--bg-white)',
                          color: 'var(--text-heading)',
                          fontSize: '13.5px'
                        }}
                      >
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Product Type</label>
                    <div className="premium-input-wrapper">
                      <Server size={15} className="premium-input-icon" style={{ zIndex: 5 }} />
                      <select
                        value={productTypeId}
                        onChange={(e) => setProductTypeId(e.target.value)}
                        style={{ 
                          width: '100%', 
                          height: '42px',
                          padding: '10px 36px 10px 40px', 
                          borderRadius: '8px', 
                          border: '1px solid var(--border-color)', 
                          outline: 'none',
                          cursor: 'pointer',
                          backgroundColor: 'var(--bg-white)',
                          color: 'var(--text-heading)',
                          fontSize: '13.5px'
                        }}
                      >
                        <option value="">No Product Type</option>
                        {productTypes.map((type) => (
                          <option key={type.id} value={type.id}>
                            {type.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="form-group" style={{ gridColumn: 'span 2' }}>
                    <label className="form-label" style={{ fontWeight: 600, color: 'var(--text-heading)' }}>Strategies (Select Multiple)</label>
                    <div style={{ 
                      display: 'grid', 
                      gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', 
                      gap: '12px',
                      padding: '12px',
                      borderRadius: '8px', 
                      border: '1px solid var(--border-color)', 
                      maxHeight: '160px',
                      overflowY: 'auto',
                      backgroundColor: 'var(--bg-white)'
                    }}>
                      {strategies.filter(s => s.status !== 'inactive' || selectedStrategyIds.includes(s.id)).map((strat) => {
                        const isChecked = selectedStrategyIds.includes(strat.id);
                        return (
                          <label key={strat.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer', color: 'var(--text-heading)', userSelect: 'none' }}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedStrategyIds(prev => [...prev, strat.id]);
                                } else {
                                  setSelectedStrategyIds(prev => prev.filter(id => id !== strat.id));
                                }
                              }}
                              style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                            />
                            {strat.name}
                          </label>
                        );
                      })}
                      {strategies.length === 0 && (
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No strategies found.</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            {/* Standalone Card: Client Dedicated Static Outbound IP & Proxy Settings */}
            <Card style={{ padding: '16px 20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '12px' }}>
                <h4 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)', display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-title)', margin: 0 }}>
                  <Shield size={18} color="var(--primary)" /> Dedicated Proxy & IP Settings
                </h4>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>


                  {/* Configure Proxy Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setProxyConfigIp(dedicatedIp || '');
                      setProxyConfigUser('');
                      setProxyConfigPass('');
                      setProxyConfigHost('');
                      setProxyConfigPort('');
                      if (proxyUrl && proxyUrl.startsWith('http://')) {
                        try {
                          const urlObj = new URL(proxyUrl);
                          setProxyConfigUser(urlObj.username ? decodeURIComponent(urlObj.username) : '');
                          setProxyConfigPass(urlObj.password ? decodeURIComponent(urlObj.password) : '');
                          setProxyConfigHost(urlObj.hostname || '');
                          setProxyConfigPort(urlObj.port || '');
                        } catch (e) {
                          // Invalid URL
                        }
                      }
                      setIsProxyModalOpen(true);
                    }}
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 600,
                      padding: '5px 12px',
                      borderRadius: '6px',
                      backgroundColor: 'var(--primary)',
                      color: 'white',
                      border: 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px'
                    }}
                  >
                    ⚙️ Configure Proxy
                  </button>

                  {/* Test Stock Buy Button */}
                  <button
                    type="button"
                    onClick={() => setTestOrderModalOpen(true)}
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 600,
                      padding: '5px 12px',
                      borderRadius: '6px',
                      backgroundColor: '#ec4899',
                      color: 'white',
                      border: 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px'
                    }}
                  >
                    ⚡ Test Stock Order
                  </button>
                </div>
              </div>

              {/* Test Stock Order Modal Dialog */}
              {testOrderModalOpen && (
                <div style={{
                  position: 'fixed',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  backgroundColor: 'rgba(15, 23, 42, 0.65)',
                  backdropFilter: 'blur(4px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 99999,
                  padding: '20px'
                }}>
                  <div style={{
                    backgroundColor: 'var(--surface-card, #ffffff)',
                    borderRadius: '16px',
                    width: '100%',
                    maxWidth: '460px',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                    border: '1px solid var(--border-light, #e2e8f0)',
                    overflow: 'hidden'
                  }}>
                    <div style={{
                      padding: '20px 24px',
                      background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                      color: 'white',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>⚡ Place Test Order</h3>
                        <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#94a3b8' }}>
                          Client: <strong>{name}</strong> ({zerodhaClientId || 'Kite Client'})
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTestOrderModalOpen(false)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#94a3b8',
                          fontSize: '20px',
                          cursor: 'pointer',
                          lineHeight: 1
                        }}
                      >
                        ✕
                      </button>
                    </div>

                    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>
                            Transaction Type
                          </label>
                          <select
                            value={testTransactionType}
                            onChange={(e: any) => setTestTransactionType(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '10px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-light)',
                              backgroundColor: 'var(--surface)',
                              fontSize: '13px',
                              fontWeight: 700,
                              color: testTransactionType === 'BUY' ? '#10b981' : '#ef4444'
                            }}
                          >
                            <option value="BUY">🟢 BUY</option>
                            <option value="SELL">🔴 SELL</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>
                            Product Type
                          </label>
                          <select
                            value={testProduct}
                            onChange={(e: any) => setTestProduct(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '10px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-light)',
                              backgroundColor: 'var(--surface)',
                              fontSize: '13px',
                              fontWeight: 600
                            }}
                          >
                            <option value="MIS">MIS (Intraday)</option>
                            <option value="CNC">CNC (Delivery)</option>
                          </select>
                        </div>
                      </div>

                      <div style={{ position: 'relative' }}>
                        <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>
                          <span>Stock Symbol (TradingSymbol) *</span>
                          {isFetchingLtp && <span style={{ color: '#0ea5e9', fontSize: '11px' }}>🔄 Fetching LTP...</span>}
                          {!isFetchingLtp && liveLtp !== null && (
                            <span style={{ color: '#10b981', fontWeight: 700, fontSize: '12px' }}>
                              LTP: ₹{liveLtp.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </span>
                          )}
                        </label>
                        <input
                          type="text"
                          value={testSymbol}
                          onChange={(e) => handleSymbolInputChange(e.target.value)}
                          onFocus={() => {
                            if (testSymbol.trim()) handleSymbolInputChange(testSymbol);
                          }}
                          placeholder="Type stock symbol (e.g. 360ONE, RELIANCE, TATAMOTORS)"
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            border: '1px solid var(--border-light)',
                            backgroundColor: 'var(--surface)',
                            fontSize: '14px',
                            fontWeight: 700,
                            letterSpacing: '0.5px'
                          }}
                        />

                        {/* Stock Autocomplete Suggestions Dropdown */}
                        {showStockDropdown && stockSuggestions.length > 0 && (
                          <div style={{
                            position: 'absolute',
                            top: '100%',
                            left: 0,
                            right: 0,
                            marginTop: '4px',
                            backgroundColor: 'var(--surface-card, #ffffff)',
                            border: '1px solid var(--border-light, #e2e8f0)',
                            borderRadius: '10px',
                            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15)',
                            zIndex: 100,
                            maxHeight: '180px',
                            overflowY: 'auto'
                          }}>
                            {stockSuggestions.map((sym) => (
                              <div
                                key={sym}
                                onClick={() => handleSelectStock(sym)}
                                style={{
                                  padding: '10px 14px',
                                  fontSize: '13px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  borderBottom: '1px solid var(--border-light, #f1f5f9)',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center'
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface, #f8fafc)')}
                                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                              >
                                <span>{sym}</span>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>NSE</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>
                            Quantity (Qty) *
                          </label>
                          <input
                            type="number"
                            value={testQty}
                            onChange={(e) => setTestQty(e.target.value)}
                            placeholder="Qty"
                            min="1"
                            style={{
                              width: '100%',
                              padding: '10px 12px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-light)',
                              backgroundColor: 'var(--surface)',
                              fontSize: '14px',
                              fontWeight: 600
                            }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>
                            Order Type
                          </label>
                          <select
                            value={testOrderType}
                            onChange={(e: any) => setTestOrderType(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '10px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-light)',
                              backgroundColor: 'var(--surface)',
                              fontSize: '13px',
                              fontWeight: 600
                            }}
                          >
                            <option value="MARKET">MARKET</option>
                            <option value="LIMIT">LIMIT</option>
                          </select>
                        </div>
                      </div>

                      {testOrderType === 'LIMIT' && (
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>
                            Limit Price (₹) *
                          </label>
                          <input
                            type="number"
                            step="0.05"
                            value={testPrice}
                            onChange={(e) => setTestPrice(e.target.value)}
                            placeholder="e.g. 1160.00"
                            style={{
                              width: '100%',
                              padding: '10px 12px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-light)',
                              backgroundColor: 'var(--surface)',
                              fontSize: '14px',
                              fontWeight: 600
                            }}
                          />
                        </div>
                      )}

                      {/* Live Calculated Price / Margin Summary Card */}
                      <div style={{
                        padding: '14px 16px',
                        borderRadius: '12px',
                        backgroundColor: 'var(--surface, #f8fafc)',
                        border: '1px solid var(--border-light, #e2e8f0)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                          <span>Per Stock Price:</span>
                          <span style={{ fontWeight: 600, color: 'var(--text-heading)' }}>
                            ₹{testPrice ? Number(testPrice).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : (liveLtp ? liveLtp.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '0.00')}
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                          <span>Quantity:</span>
                          <span style={{ fontWeight: 600, color: 'var(--text-heading)' }}>{testQty || '0'} Qty</span>
                        </div>
                        <div style={{ height: '1px', backgroundColor: 'var(--border-light)', margin: '2px 0' }} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 700 }}>
                          <span style={{ color: 'var(--text-heading)' }}>Total Estimated Price:</span>
                          <span style={{ color: testTransactionType === 'BUY' ? '#10b981' : '#ef4444', fontSize: '15px' }}>
                            ₹{((Number(testPrice || liveLtp || 0)) * (Number(testQty || 0))).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>

                      <div style={{
                        marginTop: '8px',
                        padding: '12px',
                        borderRadius: '8px',
                        backgroundColor: '#fffbe6',
                        border: '1px solid #ffe58f',
                        fontSize: '11.5px',
                        color: '#d48806'
                      }}>
                        ⚠️ <strong>Notice:</strong> Ye order client ke <strong>Zerodha Kite Account</strong> par direct execute hoga (configured dedicated proxy ke raste).
                      </div>
                    </div>

                    <div style={{
                      padding: '16px 24px',
                      backgroundColor: 'var(--surface, #f8fafc)',
                      borderTop: '1px solid var(--border-light, #e2e8f0)',
                      display: 'flex',
                      justifyContent: 'flex-end',
                      gap: '12px'
                    }}>
                      <button
                        type="button"
                        onClick={() => setTestOrderModalOpen(false)}
                        style={{
                          padding: '9px 18px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-light)',
                          backgroundColor: 'white',
                          fontSize: '13px',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSendTestOrder}
                        disabled={isSendingTestOrder}
                        style={{
                          padding: '9px 22px',
                          borderRadius: '8px',
                          border: 'none',
                          backgroundColor: testTransactionType === 'BUY' ? '#10b981' : '#ef4444',
                          color: 'white',
                          fontSize: '13px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px'
                        }}
                      >
                        {isSendingTestOrder ? 'Sending to Kite...' : `Send ${testTransactionType} Order`}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <div className="form-grid-2">
                  <div className="form-group">
                    <label className="form-label">
                      Dedicated Static IPv4 Address *
                    </label>
                    <div className="premium-input-wrapper" style={isDuplicateIp ? { border: '1.5px solid #ef4444' } : {}}>
                      <Server size={15} className="premium-input-icon" color={isDuplicateIp ? '#ef4444' : undefined} />
                      <input
                        type="text"
                        value={dedicatedIp}
                        readOnly
                        placeholder={serverIp ? `e.g. ${serverIp} or 185.220.101.5` : "Enter static IP address"}
                        className="premium-input"
                        style={{ fontSize: '13px', fontWeight: 600, fontFamily: 'monospace', color: isDuplicateIp ? '#ef4444' : undefined, backgroundColor: 'var(--surface-hover)' }}
                      />
                    </div>
                    {isDuplicateIp && (
                      <div style={{
                        marginTop: '6px',
                        padding: '8px 12px',
                        borderRadius: '6px',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        color: '#ef4444',
                        fontSize: '11.5px',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}>
                        <span>⚠️ <strong>Duplicate Static IP!</strong> IP <code>{dedicatedIp.trim()}</code> is already assigned to client <strong>{duplicateClientName}</strong>. Each client must have a unique IP.</span>
                      </div>
                    )}
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Proxy Gateway URL (Optional)
                    </label>
                    <div className="premium-input-wrapper">
                      <Globe size={15} className="premium-input-icon" />
                      <input
                        type="text"
                        value={proxyUrl}
                        readOnly
                        placeholder="http://username:password@185.220.101.5:8080"
                        className="premium-input"
                        style={{ fontSize: '12.5px', fontFamily: 'monospace', backgroundColor: 'var(--surface-hover)' }}
                      />
                    </div>
                  </div>
                </div>

                <div style={{
                  padding: '14px 18px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(14, 165, 233, 0.07)',
                  border: '1px solid rgba(14, 165, 233, 0.2)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                    <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-heading)' }}>
                      👉 <strong>Zerodha Developer Console IP Whitelist Box:</strong> Copy & paste these IPs into client's <a href="https://developers.kite.trade/profile" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)', textDecoration: 'underline' }}>developers.kite.trade ↗</a> -&gt; Profile -&gt; <strong>IP Whitelist</strong>
                    </div>
                  </div>

                  {/* Copy-paste ready block */}
                  {dedicatedIp ? (
                    <div style={{
                      backgroundColor: 'var(--surface-card, #ffffff)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                      padding: '12px 14px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px'
                    }}>
                      <div style={{ fontFamily: 'monospace', fontSize: '12px', color: 'var(--text-heading)', fontWeight: 600, whiteSpace: 'pre-line', lineHeight: '1.6' }}>
                        {dedicatedIp}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(dedicatedIp);
                          setCopiedIp(true);
                          setTimeout(() => setCopiedIp(false), 2000);
                        }}
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          padding: '6px 14px',
                          borderRadius: '6px',
                          backgroundColor: copiedIp ? '#10b981' : 'var(--primary)',
                          color: 'white',
                          border: 'none',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {copiedIp ? '✓ Whitelist IPs Copied!' : '📋 Copy All IPs to Whitelist'}
                      </button>
                    </div>
                  ) : (
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Enter Dedicated IP or Proxy Gateway above to generate exact Zerodha Whitelist IPs.
                    </div>
                  )}
                </div>
              </div>
            </Card>
          </div>
        </div>

        {/* Render Zerodha Profile details if active session profile is loaded */}
        {profile && (
          <Card style={{ padding: '24px 28px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px', borderBottom: '1px solid var(--border-light)', paddingBottom: '14px' }}>
              <div style={{ 
                width: '38px', 
                height: '38px', 
                borderRadius: '8px', 
                backgroundColor: 'rgba(14, 165, 233, 0.1)', 
                color: 'var(--primary)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '14px'
              }}>
                ZK
              </div>
              <div>
                <h4 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)', fontFamily: 'var(--font-title)' }}>
                  Active Zerodha Client Profile Details
                </h4>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Fetched directly from Zerodha Kite Connect session profile API</p>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px' }}>
              <div>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>Zerodha User ID</span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-heading)' }}>{profile.user_id || 'N/A'}</span>
              </div>
              <div>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>User Name</span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-heading)' }}>{profile.user_name || 'N/A'}</span>
              </div>
              <div>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>Email Address</span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-heading)' }}>{profile.email || 'N/A'}</span>
              </div>
              <div>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>Broker</span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-heading)' }}>{profile.broker || 'N/A'}</span>
              </div>
              <div>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>User Type</span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-heading)', textTransform: 'capitalize' }}>{profile.user_type || 'N/A'}</span>
              </div>
            </div>

            {profile.exchanges && profile.exchanges.length > 0 && (
              <div style={{ marginTop: '20px', borderTop: '1px dashed var(--border-light)', paddingTop: '16px' }}>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px', letterSpacing: '0.5px' }}>Enabled Exchanges</span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {profile.exchanges.map((exchange: string) => (
                    <span 
                      key={exchange} 
                      style={{ 
                        fontSize: '11px', 
                        fontWeight: 600, 
                        padding: '4px 10px', 
                        borderRadius: '6px', 
                        backgroundColor: 'var(--surface)', 
                        color: 'var(--text-body)',
                        border: '1px solid var(--border)'
                      }}
                    >
                      {exchange}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {profile.products && profile.products.length > 0 && (
              <div style={{ marginTop: '16px', borderTop: '1px dashed var(--border-light)', paddingTop: '16px' }}>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px', letterSpacing: '0.5px' }}>Margin Products</span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {profile.products.map((product: string) => (
                    <span 
                      key={product} 
                      style={{ 
                        fontSize: '11px', 
                        fontWeight: 600, 
                        padding: '4px 10px', 
                        borderRadius: '6px', 
                        backgroundColor: 'var(--primary-light)', 
                        color: 'var(--primary-dark)',
                        border: '1px solid var(--border-light)'
                      }}
                    >
                      {product}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {profile.order_types && profile.order_types.length > 0 && (
              <div style={{ marginTop: '16px', borderTop: '1px dashed var(--border-light)', paddingTop: '16px' }}>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px', letterSpacing: '0.5px' }}>Allowed Order Types</span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {profile.order_types.map((orderType: string) => (
                    <span 
                      key={orderType} 
                      style={{ 
                        fontSize: '11px', 
                        fontWeight: 600, 
                        padding: '4px 10px', 
                        borderRadius: '6px', 
                        backgroundColor: 'var(--accent-light)', 
                        color: 'var(--accent-dark)',
                        border: '1px solid var(--border-light)'
                      }}
                    >
                      {orderType}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Card>
        )}

        {/* Render Zerodha Margins and Funds details if active session margins are loaded */}
        {margins && (
          <Card style={{ padding: '24px 28px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px', borderBottom: '1px solid var(--border-light)', paddingBottom: '14px' }}>
              <div style={{ 
                width: '38px', 
                height: '38px', 
                borderRadius: '8px', 
                backgroundColor: 'rgba(14, 165, 233, 0.1)', 
                color: 'var(--primary)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '14px'
              }}>
                ₹
              </div>
              <div>
                <h4 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)', fontFamily: 'var(--font-title)' }}>
                  Active Zerodha Client Margins & Funds
                </h4>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Fetched directly from Zerodha Kite Connect session margins API</p>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '24px' }}>
              {/* Equity Segment */}
              {margins.equity && (
                <div style={{ 
                  padding: '20px', 
                  borderRadius: '12px', 
                  border: '1px solid var(--border-light)', 
                  backgroundColor: margins.equity.enabled ? 'var(--surface)' : 'rgba(128, 128, 128, 0.05)',
                  opacity: margins.equity.enabled ? 1 : 0.6
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                    <h5 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>Equity Segment</h5>
                    <span style={{ 
                      fontSize: '11px', 
                      fontWeight: 600, 
                      padding: '3px 8px', 
                      borderRadius: '12px', 
                      backgroundColor: margins.equity.enabled ? 'rgba(16, 185, 129, 0.1)' : 'var(--border-color)',
                      color: margins.equity.enabled ? 'var(--accent-dark)' : 'var(--text-muted)'
                    }}>
                      {margins.equity.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>

                  {margins.equity.enabled && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      <div style={{ padding: '12px', backgroundColor: 'rgba(14, 165, 233, 0.05)', borderRadius: '8px', border: '1px solid rgba(14, 165, 233, 0.1)' }}>
                        <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Net Cash Balance</span>
                        <span style={{ fontSize: '20px', fontWeight: 800, color: 'var(--primary)' }}>
                          ₹{margins.equity.net?.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div className="margin-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                        {/* Available */}
                        <div>
                          <h6 style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '8px', borderBottom: '1px solid var(--border-light)', paddingBottom: '4px' }}>Available Cash</h6>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Opening:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.equity.available?.opening_balance?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Live Balance:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.equity.available?.live_balance?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Cash:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.equity.available?.cash?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Intraday Payin:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.equity.available?.intraday_payin?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Collateral:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.equity.available?.collateral?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                          </div>
                        </div>

                        {/* Utilised */}
                        <div>
                          <h6 style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '8px', borderBottom: '1px solid var(--border-light)', paddingBottom: '4px' }}>Utilised Margins</h6>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Debits:</span>
                              <span style={{ fontWeight: 600, color: 'var(--danger)' }}>₹{margins.equity.utilised?.debits?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>SPAN:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.equity.utilised?.span?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Exposure:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.equity.utilised?.exposure?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>M2M Realised:</span>
                              <span style={{ fontWeight: 600, color: (margins.equity.utilised?.m2m_realised || 0) >= 0 ? 'var(--accent)' : 'var(--danger)' }}>
                                ₹{margins.equity.utilised?.m2m_realised?.toLocaleString('en-IN') || '0.00'}
                              </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>M2M Unrealised:</span>
                              <span style={{ fontWeight: 600, color: (margins.equity.utilised?.m2m_unrealised || 0) >= 0 ? 'var(--accent)' : 'var(--danger)' }}>
                                ₹{margins.equity.utilised?.m2m_unrealised?.toLocaleString('en-IN') || '0.00'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Commodity Segment */}
              {margins.commodity && (
                <div style={{ 
                  padding: '20px', 
                  borderRadius: '12px', 
                  border: '1px solid var(--border-light)', 
                  backgroundColor: margins.commodity.enabled ? 'var(--surface)' : 'rgba(128, 128, 128, 0.05)',
                  opacity: margins.commodity.enabled ? 1 : 0.6
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                    <h5 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>Commodity Segment</h5>
                    <span style={{ 
                      fontSize: '11px', 
                      fontWeight: 600, 
                      padding: '3px 8px', 
                      borderRadius: '12px', 
                      backgroundColor: margins.commodity.enabled ? 'rgba(16, 185, 129, 0.1)' : 'var(--border-color)',
                      color: margins.commodity.enabled ? 'var(--accent-dark)' : 'var(--text-muted)'
                    }}>
                      {margins.commodity.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>

                  {margins.commodity.enabled && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      <div style={{ padding: '12px', backgroundColor: 'rgba(14, 165, 233, 0.05)', borderRadius: '8px', border: '1px solid rgba(14, 165, 233, 0.1)' }}>
                        <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Net Cash Balance</span>
                        <span style={{ fontSize: '20px', fontWeight: 800, color: 'var(--primary)' }}>
                          ₹{margins.commodity.net?.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div className="margin-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                        {/* Available */}
                        <div>
                          <h6 style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '8px', borderBottom: '1px solid var(--border-light)', paddingBottom: '4px' }}>Available Cash</h6>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Opening:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.commodity.available?.opening_balance?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Live Balance:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.commodity.available?.live_balance?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Cash:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.commodity.available?.cash?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Intraday Payin:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.commodity.available?.intraday_payin?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Collateral:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.commodity.available?.collateral?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                          </div>
                        </div>

                        {/* Utilised */}
                        <div>
                          <h6 style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '8px', borderBottom: '1px solid var(--border-light)', paddingBottom: '4px' }}>Utilised Margins</h6>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Debits:</span>
                              <span style={{ fontWeight: 600, color: 'var(--danger)' }}>₹{margins.commodity.utilised?.debits?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>SPAN:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.commodity.utilised?.span?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Exposure:</span>
                              <span style={{ fontWeight: 600 }}>₹{margins.commodity.utilised?.exposure?.toLocaleString('en-IN') || '0.00'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>M2M Realised:</span>
                              <span style={{ fontWeight: 600, color: (margins.commodity.utilised?.m2m_realised || 0) >= 0 ? 'var(--accent)' : 'var(--danger)' }}>
                                ₹{margins.commodity.utilised?.m2m_realised?.toLocaleString('en-IN') || '0.00'}
                              </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>M2M Unrealised:</span>
                              <span style={{ fontWeight: 600, color: (margins.commodity.utilised?.m2m_unrealised || 0) >= 0 ? 'var(--accent)' : 'var(--danger)' }}>
                                ₹{margins.commodity.utilised?.m2m_unrealised?.toLocaleString('en-IN') || '0.00'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Card>
        )}

        {/* Action Controls */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '16px', borderTop: '1px solid var(--border-light)', paddingTop: '20px' }}>
          <Button 
            type="button" 
            variant="secondary" 
            onClick={() => router.push(APP_ROUTES.ADMIN_CLIENTS)} 
            style={{ padding: '12px 28px', fontSize: '14px', fontWeight: 600 }}
          >
            Cancel
          </Button>
          <Button 
            type="submit" 
            disabled={isSaving}
            style={{ 
              padding: '12px 28px', 
              fontSize: '14px', 
              fontWeight: 600,
              background: 'linear-gradient(135deg, var(--primary) 0%, var(--primary-dark) 100%)',
              color: 'white',
              boxShadow: 'var(--shadow-blue)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            {isSaving ? (
              <>
                <span style={{
                  width: '14px',
                  height: '14px',
                  border: '2px solid rgba(255,255,255,0.3)',
                  borderTopColor: 'white',
                  borderRadius: '50%',
                  display: 'inline-block',
                  animation: 'spin 0.8s linear infinite'
                }} />
                Saving...
              </>
            ) : (
              'Save & Update Client'
            )}
          </Button>
        </div>
      </form>

      {/* Proxy Configuration Modal */}
      {isProxyModalOpen && (
        <Modal
          isOpen={isProxyModalOpen}
          onClose={() => setIsProxyModalOpen(false)}
          title="Configure Dedicated Proxy & IP"
          footer={
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
              <Button variant="secondary" onClick={() => setIsProxyModalOpen(false)}>Cancel</Button>
              <Button 
                type="button"
                onClick={handleSaveProxyConfig} 
                disabled={isSavingProxy}
              >
                {isSavingProxy ? 'Saving...' : 'Save Configuration'}
              </Button>
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label className="form-label" style={{ marginBottom: 0 }}>Dedicated Static IP *</label>
                {serverIp && (
                  <button
                    type="button"
                    onClick={() => {
                      setProxyConfigIp(serverIp);
                    }}
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      padding: '3px 8px',
                      borderRadius: '4px',
                      backgroundColor: 'var(--surface-hover)',
                      color: 'var(--primary)',
                      border: '1px solid var(--border-light)',
                      cursor: 'pointer'
                    }}
                  >
                    Use Server IP ({serverIp})
                  </button>
                )}
              </div>
              <input
                type="text"
                value={proxyConfigIp}
                onChange={(e) => setProxyConfigIp(e.target.value)}
                placeholder="e.g. 185.220.101.5"
                className="premium-input"
              />
            </div>
            
            <div style={{ display: 'flex', gap: '12px' }}>
              <div className="form-group" style={{ flex: 2 }}>
                <label className="form-label">Proxy Hostname / IP</label>
                <input
                  type="text"
                  value={proxyConfigHost}
                  onChange={(e) => setProxyConfigHost(e.target.value)}
                  placeholder="e.g. proxy.example.com"
                  className="premium-input"
                />
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label className="form-label">Port</label>
                <input
                  type="text"
                  value={proxyConfigPort}
                  onChange={(e) => setProxyConfigPort(e.target.value)}
                  placeholder="e.g. 8080"
                  className="premium-input"
                />
              </div>
            </div>
            
            <div style={{ display: 'flex', gap: '12px' }}>
              <div className="form-group" style={{ flex: 1 }}>
                <label className="form-label">Username</label>
                <input
                  type="text"
                  value={proxyConfigUser}
                  onChange={(e) => setProxyConfigUser(e.target.value)}
                  placeholder="Proxy Username"
                  className="premium-input"
                />
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label className="form-label">Password</label>
                <input
                  type="text"
                  value={proxyConfigPass}
                  onChange={(e) => setProxyConfigPass(e.target.value)}
                  placeholder="Proxy Password"
                  className="premium-input"
                />
              </div>
            </div>

          </div>
        </Modal>
      )}

      {/* Custom Alert/Confirmation Modal */}
      {alertModal && (
        <Modal
          isOpen={!!alertModal}
          onClose={() => setAlertModal(null)}
          title={alertModal.title}
          footer={
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
              {alertModal.onConfirm ? (
                <>
                  <Button variant="secondary" onClick={() => setAlertModal(null)}>Cancel</Button>
                  <Button onClick={() => {
                    const confirmFn = alertModal.onConfirm;
                    setAlertModal(null);
                    if (confirmFn) confirmFn();
                  }}>Confirm</Button>
                </>
              ) : (
                <Button onClick={() => setAlertModal(null)}>OK</Button>
              )}
            </div>
          }
        >
          <div style={{ fontSize: '14px', color: 'var(--text-body)', lineHeight: 1.5 }}>
            {alertModal.message}
          </div>
        </Modal>
      )}
      <style>{`
        @media (max-width: 768px) {
          .margin-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
