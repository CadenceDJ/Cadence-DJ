import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { winBackEmails } from "@/lib/db/schema";
import { sql } from "drizzle-orm";
import { sendWinBackEmail } from "@/lib/email/send";
import { randomUUID } from "crypto";

const CRON_SECRET = process.env.CRON_SECRET;

interface LapsedUser {
  id: string;
  email: string;
  name: string | null;
  daysSinceCanceled: number;
}

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");
    if (!CRON_SECRET || authHeader !== `Bearer ${CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const now = new Date();
    const results = { day_7: 0, day_30: 0, day_90: 0, errors: 0 };

    // Find canceled subscriptions with their cancellation timing
    // We use current_period_end as the effective cancellation date
    const lapsedUsers = await db.all<LapsedUser>(sql`
      SELECT
        u.id,
        u.email,
        u.name,
        CAST((${Math.floor(now.getTime() / 1000)} - s.current_period_end) / 86400 AS INTEGER) as daysSinceCanceled
      FROM users u
      INNER JOIN subscriptions s ON s.user_id = u.id
      WHERE s.status = 'canceled'
        AND s.stripe_subscription_id NOT LIKE 'comp_%'
        AND s.stripe_subscription_id NOT LIKE 'fnf_%'
        AND NOT EXISTS (
          SELECT 1 FROM subscriptions s2
          WHERE s2.user_id = u.id AND s2.status = 'active'
        )
      GROUP BY u.id
      HAVING daysSinceCanceled >= 7
      LIMIT 100
    `);

    for (const user of lapsedUsers) {
      try {
        const days = user.daysSinceCanceled;
        let type: "day_7" | "day_30" | "day_90" | null = null;

        if (days >= 90) type = "day_90";
        else if (days >= 30) type = "day_30";
        else if (days >= 7) type = "day_7";

        if (!type) continue;

        // Check if this type was already sent
        const [alreadySent] = await db.all<{ count: number }>(sql`
          SELECT count(*) as count FROM win_back_emails
          WHERE user_id = ${user.id} AND type = ${type}
        `);

        if (alreadySent.count > 0) continue;

        // Send the email
        await sendWinBackEmail(user.email, {
          name: user.name || undefined,
          type,
        });

        // Record it
        await db.insert(winBackEmails).values({
          id: randomUUID(),
          userId: user.id,
          type,
          sentAt: now,
        });

        results[type]++;
      } catch (err) {
        console.error(`Win-back error for userId=${user.id}:`, err);
        results.errors++;
      }
    }

    return NextResponse.json({
      ok: true,
      lapsedUsers: lapsedUsers.length,
      ...results,
    });
  } catch (err) {
    console.error("Win-back cron error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
