import { NextResponse } from 'next/server';
import { prisma } from '@/database/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const subscriptions = await prisma.subscription.findMany({
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            mobile: true,
            isDeleted: true,
            client: {
              select: {
                id: true,
                zerodhaClientId: true,
              },
            },
          },
        },
        plan: {
          select: {
            id: true,
            name: true,
            price: true,
            durationDays: true,
          },
        },
      },
      orderBy: { endDate: 'desc' },
    });

    // Keep only the latest subscription per user
    const latestByUser = new Map<string, typeof subscriptions[number]>();
    for (const sub of subscriptions) {
      if (!sub.user || sub.user.isDeleted) continue;
      if (!latestByUser.has(sub.userId)) {
        latestByUser.set(sub.userId, sub);
      }
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const MS_PER_DAY = 1000 * 60 * 60 * 24;

    const items = Array.from(latestByUser.values())
      .map((sub) => {
        const end = new Date(sub.endDate);
        const endStart = new Date(end.getFullYear(), end.getMonth(), end.getDate());
        const diffDays = Math.round((endStart.getTime() - todayStart.getTime()) / MS_PER_DAY);

        return {
          subscriptionId: sub.id,
          userId: sub.userId,
          clientId: sub.user.client?.id || null,
          zerodhaClientId: sub.user.client?.zerodhaClientId || null,
          name: sub.user.name,
          email: sub.user.email,
          mobile: sub.user.mobile || null,
          planName: sub.plan?.name || 'N/A',
          planPrice: sub.plan?.price ? Number(sub.plan.price) : 0,
          endDate: sub.endDate.toISOString(),
          status: sub.status,
          diffDays,
          category: diffDays < 0 ? 'expired' : 'expiring_soon',
        };
      })
      .filter((item) => item.diffDays <= 7)
      .sort((a, b) => new Date(a.endDate).getTime() - new Date(b.endDate).getTime());

    return NextResponse.json({
      success: true,
      items,
      counts: {
        total: items.length,
        expiringSoon: items.filter((i) => i.category === 'expiring_soon').length,
        expired: items.filter((i) => i.category === 'expired').length,
      },
    });
  } catch (error: any) {
    console.error('Error fetching expiring subscriptions:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch expiring subscriptions' },
      { status: 500 }
    );
  }
}
