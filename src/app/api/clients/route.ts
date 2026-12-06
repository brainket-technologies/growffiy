export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/database/db';
import { encryptText } from '../../../shared/utils/crypto';
import { sendClientWelcomeEmail } from '../../../shared/services/mail';
import { KiteClient } from '../../../shared/services/kite';


import { getCachedData, invalidateCache } from '../../../shared/utils/redis';

export async function GET() {
  try {
    const dbClients = await getCachedData('all_clients', async () => {
      return await prisma.client.findMany({
        where: {
          user: { is: { isDeleted: false } }
        },
        include: { user: true, productType: true, assignments: { include: { strategy: true } } },
      });
    }, 15);
    
    const enrichedClients = await Promise.all(dbClients.map(async (c: any) => {
      let liveMargin = null;
      if (c.accessToken && c.zerodhaApiKey) {
        try {
          const marginRes = await KiteClient.getMargins(c.zerodhaApiKey, c.accessToken);
          if (marginRes && marginRes.status === 'success' && marginRes.data?.equity?.net !== undefined) {
            liveMargin = Number(marginRes.data.equity.net);
          }
        } catch (err) {
          console.error(`Error fetching margin for ${c.zerodhaClientId}:`, err);
        }
      }
      return {
        ...c,
        liveMargin
      };
    }));

    return NextResponse.json({ success: true, clients: enrichedClients });
  } catch (error: any) {
    console.error('CLIENTS API ERROR:', error);
    return NextResponse.json({ success: false, error: 'Database query failed: ' + error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, email, mobile, userId, password, zerodhaClientId, zerodhaApiKey, zerodhaApiSecret, zerodhaPassword, zerodhaTotpSecret, dedicatedIp, proxyUrl, capital, riskPercentage, strategyId, productTypeId } = body;

    // Auto-generate credentials for the client
    const cleanName = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const generatedUserId = userId || `${cleanName}${Math.floor(100 + Math.random() * 900)}`;

    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let generatedPassword = '';
    for (let i = 0; i < 8; i++) {
      generatedPassword += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    const finalPassword = password || `grw_${generatedPassword}`;

    try {
      if (dedicatedIp && dedicatedIp.trim()) {
        const formattedIp = dedicatedIp.trim();
        const existingClientWithIp = await prisma.client.findFirst({
          where: { dedicatedIp: formattedIp },
          include: { user: true }
        });
        if (existingClientWithIp) {
          return NextResponse.json({
            success: false,
            error: `Static IP address "${formattedIp}" is already assigned to client "${existingClientWithIp.user.name || existingClientWithIp.zerodhaClientId}". Each client must have a unique static IP.`
          }, { status: 400 });
        }
      }

      const encryptedPassword = encryptText(finalPassword);

      const newUser = await prisma.user.create({
        data: {
          name,
          email,
          mobile: mobile ? String(mobile).trim() : null,
          userId: generatedUserId,
          password: encryptedPassword, // Client logs in with this generated password
          role: 'client',
        },
      });

      const newClient = await prisma.client.create({
        data: {
          userId: newUser.id,
          zerodhaClientId,
          zerodhaApiKey,
          zerodhaApiSecret,
          zerodhaPassword,
          zerodhaTotpSecret,
          dedicatedIp: dedicatedIp ? dedicatedIp.trim() : null,
          proxyUrl: proxyUrl ? proxyUrl.trim() : null,
          capital: Math.max(-1, Number(capital)),
          perDayTradeAmount: body.perDayTradeAmount ? Number(body.perDayTradeAmount) : 0,
          productTypeId,
          tradingStatus: 'inactive',
          subscriptionStatus: 'pending',
        },
        include: { user: true, productType: true, assignments: { include: { strategy: true } } },
      });

      const targetStrategyIds: string[] = [];
      if (body.strategyIds && Array.isArray(body.strategyIds)) {
        targetStrategyIds.push(...body.strategyIds);
      } else if (strategyId) {
        targetStrategyIds.push(strategyId);
      }

      if (targetStrategyIds.length > 0) {
        await prisma.strategyAssignment.createMany({
          data: targetStrategyIds.map(sId => ({
            clientId: newClient.id,
            strategyId: sId,
            status: 'active'
          }))
        });
      }

      // Trigger welcome email notification asynchronously if mail option is turned on
      try {
        const originUrl = request.headers.get('origin') || request.headers.get('host') || 'http://localhost:3000';
        // Normalize HTTP protocol wrapper for host fallback if origin is missing
        const formattedOrigin = originUrl.startsWith('http') ? originUrl : `https://${originUrl}`;
        const loginUrl = `${formattedOrigin}/login`;
        // Non-blocking fire and forget welcome email
        sendClientWelcomeEmail({
          email: newUser.email,
          name: newUser.name,
          userId: newUser.userId,
          passwordHashOrPlain: finalPassword,
          loginUrl
        }).catch(err => console.error('Background welcome email error:', err));
      } catch (mailErr) {
        console.error('Mail dispatch setup error:', mailErr);
      }

      await invalidateCache('all_clients');

      return NextResponse.json({
        success: true,
        client: newClient,
        generatedCredentials: {
          userId: generatedUserId,
          password: finalPassword
        }
      });
    } catch (e: any) {
      console.error('Database client creation failed:', e);
      return NextResponse.json({ success: false, error: e.message }, { status: 500 });
    }
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

