import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

/* ── Users ────────────────────────────────────────────── */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(), // nanoid or UUID
  email: text("email").notNull().unique(),
  name: text("name"),
  stripeCustomerId: text("stripe_customer_id").unique(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/* ── Subscriptions ────────────────────────────────────── */
export const subscriptions = sqliteTable("subscriptions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  stripeSubscriptionId: text("stripe_subscription_id").notNull().unique(),
  status: text("status", {
    enum: ["active", "canceled", "past_due", "incomplete", "trialing", "unpaid"],
  }).notNull(),
  currentPeriodEnd: integer("current_period_end", { mode: "timestamp" }).notNull(),
  activeDeviceId: text("active_device_id").references(() => devices.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/* ── Devices ──────────────────────────────────────────── */
export const devices = sqliteTable("devices", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  deviceFingerprint: text("device_fingerprint").notNull(),
  deviceName: text("device_name"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp" }).notNull(),
});

/* ── Device Transfers ─────────────────────────────────── */
export const deviceTransfers = sqliteTable("device_transfers", {
  id: text("id").primaryKey(),
  subscriptionId: text("subscription_id")
    .notNull()
    .references(() => subscriptions.id),
  fromDeviceId: text("from_device_id").references(() => devices.id),
  toDeviceId: text("to_device_id")
    .notNull()
    .references(() => devices.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});
