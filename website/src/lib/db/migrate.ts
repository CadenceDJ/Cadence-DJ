/**
 * @deprecated — DO NOT USE. This file is stale and missing columns (plan, active_device_id_2).
 * The Drizzle schema (schema.ts) is the source of truth.
 * For production migrations, use: npx drizzle-kit push
 */
import { createClient } from "@libsql/client";

const DB_URL = process.env.TURSO_DATABASE_URL ?? "file:cadence.db";

const client = createClient({
  url: DB_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

async function migrate() {
  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT,
      password_hash TEXT,
      phone TEXT,
      stripe_customer_id TEXT UNIQUE,
      marketing_opt_in INTEGER DEFAULT 0,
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

    CREATE TABLE IF NOT EXISTS auth_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      session_token TEXT NOT NULL UNIQUE,
      expires INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS oauth_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      provider_account_id TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS waitlist_entries (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_credits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      subscription_id TEXT REFERENCES subscriptions(id),
      admin_email TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('grant','extension','plan_change','revoke')),
      plan TEXT,
      days_granted INTEGER,
      note TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_admin_credits_user ON admin_credits(user_id);
    CREATE INDEX IF NOT EXISTS idx_admin_credits_sub ON admin_credits(subscription_id);
    CREATE INDEX IF NOT EXISTS idx_oauth_provider ON oauth_accounts(provider, provider_account_id);
    CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_accounts(user_id);
    CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);
    CREATE INDEX IF NOT EXISTS idx_devices_fingerprint ON devices(device_fingerprint);
    CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id);
    CREATE INDEX IF NOT EXISTS idx_transfers_sub ON device_transfers(subscription_id);
    CREATE INDEX IF NOT EXISTS idx_transfers_created ON device_transfers(created_at);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash ON refresh_tokens(token_hash);
  `);

  console.log("✓ Database migrated:", DB_URL);
}

migrate().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
