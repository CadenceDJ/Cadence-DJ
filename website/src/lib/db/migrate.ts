/**
 * Run with: npx tsx src/lib/db/migrate.ts
 * Creates all tables from the Drizzle schema.
 */
import Database from "better-sqlite3";
import path from "path";

const DB_PATH = process.env.DATABASE_URL ?? path.join(process.cwd(), "cadence.db");
const sqlite = new Database(DB_PATH);

sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT,
    stripe_customer_id TEXT UNIQUE,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    device_fingerprint TEXT NOT NULL,
    device_name TEXT,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    stripe_subscription_id TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK(status IN ('active','canceled','past_due','incomplete','trialing','unpaid')),
    current_period_end INTEGER NOT NULL,
    active_device_id TEXT REFERENCES devices(id),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS device_transfers (
    id TEXT PRIMARY KEY,
    subscription_id TEXT NOT NULL REFERENCES subscriptions(id),
    from_device_id TEXT REFERENCES devices(id),
    to_device_id TEXT NOT NULL REFERENCES devices(id),
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);
  CREATE INDEX IF NOT EXISTS idx_devices_fingerprint ON devices(device_fingerprint);
  CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id);
  CREATE INDEX IF NOT EXISTS idx_transfers_sub ON device_transfers(subscription_id);
  CREATE INDEX IF NOT EXISTS idx_transfers_created ON device_transfers(created_at);
`);

console.log("✓ Database migrated:", DB_PATH);
sqlite.close();
