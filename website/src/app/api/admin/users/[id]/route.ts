import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, subscriptions, devices, deviceTransfers, oauthAccounts, adminCredits } from "@/lib/db/schema";
import { eq, desc } from "drizzle-orm";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const { id } = await params;

    // Fetch user
    const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Fetch subscription
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, id))
      .limit(1);

    // Fetch devices
    const userDevices = await db
      .select()
      .from(devices)
      .where(eq(devices.userId, id))
      .orderBy(desc(devices.lastSeenAt));

    // Fetch transfer history if subscription exists
    let transfers: Array<{
      id: string;
      fromDeviceId: string | null;
      toDeviceId: string;
      createdAt: string;
    }> = [];

    if (sub) {
      const rows = await db
        .select()
        .from(deviceTransfers)
        .where(eq(deviceTransfers.subscriptionId, sub.id))
        .orderBy(desc(deviceTransfers.createdAt));

      transfers = rows.map((t) => ({
        id: t.id,
        fromDeviceId: t.fromDeviceId,
        toDeviceId: t.toDeviceId,
        createdAt: t.createdAt.toISOString(),
      }));
    }

    // Fetch OAuth accounts
    const oauthRows = await db
      .select()
      .from(oauthAccounts)
      .where(eq(oauthAccounts.userId, id));

    // Fetch admin credits (audit log)
    let creditRows: Array<typeof adminCredits.$inferSelect> = [];
    try {
      creditRows = await db
        .select()
        .from(adminCredits)
        .where(eq(adminCredits.userId, id))
        .orderBy(desc(adminCredits.createdAt));
    } catch {
      // Table may not exist yet — gracefully skip
    }

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        firstName: user.firstName,
        lastName: user.lastName,
        artistName: user.artistName,
        country: user.country,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        emailVerified: user.emailVerified ?? false,
        marketingOptIn: user.marketingOptIn ?? false,
        betaAccess: user.betaAccess ?? false,
        betaInterest: user.betaInterest ?? false,
        betaInviteStatus: user.betaInviteStatus ?? null,
        betaInvitedAt: user.betaInvitedAt?.toISOString() ?? null,
        createdAt: user.createdAt.toISOString(),
        stripeCustomerId: user.stripeCustomerId,
        hasPassword: !!user.passwordHash,
      },
      subscription: sub
        ? {
            id: sub.id,
            stripeSubscriptionId: sub.stripeSubscriptionId,
            plan: sub.plan,
            status: sub.status,
            currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
            activeDeviceId: sub.activeDeviceId,
            activeDeviceId2: sub.activeDeviceId2,
            createdAt: sub.createdAt.toISOString(),
          }
        : null,
      oauthAccounts: oauthRows.map((o) => ({
        id: o.id,
        provider: o.provider,
        providerAccountId: o.providerAccountId,
        createdAt: o.createdAt.toISOString(),
      })),
      devices: userDevices.map((d) => ({
        id: d.id,
        deviceFingerprint: d.deviceFingerprint,
        deviceName: d.deviceName,
        createdAt: d.createdAt.toISOString(),
        lastSeenAt: d.lastSeenAt.toISOString(),
        isActive: sub?.activeDeviceId === d.id || sub?.activeDeviceId2 === d.id,
      })),
      transfers,
      adminCredits: creditRows.map((c) => ({
        id: c.id,
        adminEmail: c.adminEmail,
        action: c.action,
        plan: c.plan,
        daysGranted: c.daysGranted,
        note: c.note,
        createdAt: c.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("Admin user detail error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
