import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq, desc } from "drizzle-orm";

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const filter = req.nextUrl.searchParams.get("filter") ?? "opted-in";
    const where = filter === "opted-in" ? eq(users.marketingOptIn, true) : undefined;

    const rows = await db
      .select({
        email: users.email,
        name: users.name,
        phone: users.phone,
        marketingOptIn: users.marketingOptIn,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt));

    const header = "email,name,phone,opted_in,joined_date";
    const csvRows = rows.map((u) => {
      const name = (u.name ?? "").replace(/"/g, '""');
      const phone = (u.phone ?? "").replace(/"/g, '""');
      return `"${u.email}","${name}","${phone}",${u.marketingOptIn ? "true" : "false"},${u.createdAt.toISOString().split("T")[0]}`;
    });

    const csv = [header, ...csvRows].join("\n");

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="marketing-list-${new Date().toISOString().split("T")[0]}.csv"`,
      },
    });
  } catch (err) {
    console.error("Admin marketing export error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
