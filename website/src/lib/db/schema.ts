import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";

/* ── Users ────────────────────────────────────────────── */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(), // nanoid or UUID
  email: text("email").notNull().unique(),
  name: text("name"),
  firstName: text("first_name"),
  lastName: text("last_name"),
  artistName: text("artist_name"),
  country: text("country"),
  phone: text("phone"),
  avatarUrl: text("avatar_url"),
  passwordHash: text("password_hash"),
  stripeCustomerId: text("stripe_customer_id").unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).default(false),
  marketingOptIn: integer("marketing_opt_in", { mode: "boolean" }).default(false),
  betaAccess: integer("beta_access", { mode: "boolean" }).default(false),
  betaInterest: integer("beta_interest", { mode: "boolean" }).default(false),
  betaInviteStatus: text("beta_invite_status"), // "active" | "invited" | "revoked" | null
  betaInvitedBy: text("beta_invited_by"),
  betaInvitedAt: integer("beta_invited_at", { mode: "timestamp" }),
  mustChangePassword: integer("must_change_password", { mode: "boolean" }).default(false),
  deletedAt: integer("deleted_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/* ── Auth Sessions (NextAuth) ────────────────────────── */
export const authSessions = sqliteTable("auth_sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  sessionToken: text("session_token").notNull().unique(),
  expires: integer("expires", { mode: "timestamp" }).notNull(),
});

/* ── Refresh Tokens (desktop app) ────────────────────── */
export const refreshTokens = sqliteTable("refresh_tokens", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/* ── Subscriptions ────────────────────────────────────── */
export const subscriptions = sqliteTable("subscriptions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  stripeSubscriptionId: text("stripe_subscription_id").notNull().unique(),
  plan: text("plan", { enum: ["free", "pro", "max", "friends_family"] }).notNull().default("pro"),
  status: text("status", {
    enum: ["active", "canceled", "past_due", "incomplete", "trialing", "unpaid"],
  }).notNull(),
  currentPeriodEnd: integer("current_period_end", { mode: "timestamp" }).notNull(),
  activeDeviceId: text("active_device_id").references(() => devices.id),
  activeDeviceId2: text("active_device_id_2").references(() => devices.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
}, (table) => ({
  planIdx: index("idx_subscriptions_plan").on(table.plan),
  statusIdx: index("idx_subscriptions_status").on(table.status),
}));

/* ── Devices ──────────────────────────────────────────── */
export const devices = sqliteTable("devices", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  deviceFingerprint: text("device_fingerprint").notNull(),
  deviceName: text("device_name"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp" }).notNull(),
}, (table) => ({
  userFingerprintUniq: uniqueIndex("uniq_devices_user_fingerprint").on(table.userId, table.deviceFingerprint),
}));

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

/* ── Password Reset Tokens ────────────────────────────── */
export const passwordResetTokens = sqliteTable("password_reset_tokens", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/* ── Email Verification Tokens ────────────────────────── */
export const emailVerificationTokens = sqliteTable("email_verification_tokens", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/* ── OAuth Accounts (Apple/Google sign-in) ───────────── */
export const oauthAccounts = sqliteTable("oauth_accounts", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(), // "google" | "apple"
  providerAccountId: text("provider_account_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
}, (table) => ({
  providerAccountUniq: uniqueIndex("uniq_oauth_provider_account").on(table.provider, table.providerAccountId),
}));

/* ── Admin Credits (audit log for admin actions) ─────── */
export const adminCredits = sqliteTable("admin_credits", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  subscriptionId: text("subscription_id").references(() => subscriptions.id),
  adminEmail: text("admin_email").notNull(),
  action: text("action", {
    enum: [
      "grant", "extension", "plan_change", "revoke",
      "delete_user", "set_password", "reset_password",
      "cancel_subscription", "deactivate_device", "delete_device",
      "unlink_oauth", "create_user",
    ],
  }).notNull(),
  plan: text("plan"), // plan at time of action
  daysGranted: integer("days_granted"), // null for revoke
  note: text("note"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/* ── Admin Notes ─────────────────────────────────────── */
export const adminNotes = sqliteTable("admin_notes", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  adminEmail: text("admin_email").notNull(),
  content: text("content").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/* ── Webhook Events (Stripe) ────────────────────────── */
export const webhookEvents = sqliteTable("webhook_events", {
  id: text("id").primaryKey(),
  stripeEventId: text("stripe_event_id").notNull().unique(),
  type: text("type").notNull(),
  status: text("status", { enum: ["processed", "failed", "ignored"] }).notNull(),
  payload: text("payload"), // JSON string
  error: text("error"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/* ── Referral Codes ──────────────────────────────────── */
export const referralCodes = sqliteTable("referral_codes", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  code: text("code").notNull().unique(),
  redemptions: integer("redemptions").notNull().default(0),
  maxRedemptions: integer("max_redemptions"), // null = unlimited
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const referralRedemptions = sqliteTable("referral_redemptions", {
  id: text("id").primaryKey(),
  codeId: text("code_id")
    .notNull()
    .references(() => referralCodes.id),
  referrerId: text("referrer_id")
    .notNull()
    .references(() => users.id),
  referredId: text("referred_id")
    .notNull()
    .references(() => users.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/* ── Conversion Offers (likely-to-convert funnel) ────── */
export const conversionOffers = sqliteTable("conversion_offers", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  promoCode: text("promo_code").notNull(),
  stripePromoId: text("stripe_promo_id").notNull(),
  stripeCouponId: text("stripe_coupon_id").notNull(),
  emailSentAt: integer("email_sent_at", { mode: "timestamp" }).notNull(),
  redeemedAt: integer("redeemed_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/* ── Win-Back Emails ─────────────────────────────────── */
export const winBackEmails = sqliteTable("win_back_emails", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  type: text("type", { enum: ["day_7", "day_30", "day_90"] }).notNull(),
  sentAt: integer("sent_at", { mode: "timestamp" }).notNull(),
});

/* ── Notification Preferences ────────────────────────── */
export const notificationPreferences = sqliteTable("notification_preferences", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  marketingEmails: integer("marketing_emails", { mode: "boolean" }).default(true),
  productUpdates: integer("product_updates", { mode: "boolean" }).default(true),
  securityAlerts: integer("security_alerts", { mode: "boolean" }).default(true),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/* ── Waitlist ─────────────────────────────────────────── */
export const waitlistEntries = sqliteTable("waitlist_entries", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/* ── Music Service Tokens (Spotify, SoundCloud OAuth) ── */
export const musicServiceTokens = sqliteTable("music_service_tokens", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(), // "spotify" | "soundcloud"
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  expiresAt: integer("expires_at", { mode: "timestamp" }),
  profile: text("profile"), // JSON string
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
}, (table) => ({
  userProviderUniq: uniqueIndex("uniq_music_tokens_user_provider").on(table.userId, table.provider),
}));

/* ── Cloud Backups ───────────────────────────────────── */
export const backups = sqliteTable("backups", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  sizeBytes: integer("size_bytes").notNull(),
  sources: text("sources").notNull(), // JSON string — e.g. ["rekordbox","serato"]
  r2Key: text("r2_key").notNull(), // "backups/{userId}/{backupId}.zip"
  keyVersion: integer("key_version").notNull().default(1), // encryption secret rotation
  encryptionSalt: text("encryption_salt"), // per-backup random salt for key derivation
  status: text("status", { enum: ["pending", "complete"] }).notNull().default("pending"),
  deletedAt: integer("deleted_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
}, (table) => ({
  userIdx: index("idx_backups_user_id").on(table.userId),
  statusIdx: index("idx_backups_status").on(table.status),
}));

/* ── Downloads ─────────────────────────────────────────── */
export const downloads = sqliteTable("downloads", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  version: text("version").notNull(),
  platform: text("platform").notNull(), // "macos" | "windows" | "linux"
  userAgent: text("user_agent"),
  ipAddress: text("ip_address"),
  downloadedAt: integer("downloaded_at", { mode: "timestamp" }).notNull(),
}, (table) => ({
  userIdx: index("idx_downloads_user_id").on(table.userId),
  versionIdx: index("idx_downloads_version").on(table.version),
}));
