import { sqliteTable, AnySQLiteColumn, uniqueIndex, foreignKey, text, integer } from "drizzle-orm/sqlite-core"
  import { sql } from "drizzle-orm"

export const passwordResetTokens = sqliteTable("password_reset_tokens", {
	id: text().primaryKey().notNull(),
	userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" } ),
	tokenHash: text("token_hash").notNull(),
	expiresAt: integer("expires_at").notNull(),
	createdAt: integer("created_at").notNull(),
},
(table) => [
	uniqueIndex("password_reset_tokens_token_hash_unique").on(table.tokenHash),
]);

export const users = sqliteTable("users", {
	id: text().primaryKey().notNull(),
	email: text().notNull(),
	name: text(),
	passwordHash: text("password_hash"),
	stripeCustomerId: text("stripe_customer_id"),
	createdAt: integer("created_at").notNull(),
	marketingOptIn: integer("marketing_opt_in").default(0),
	phone: text(),
},
(table) => [
	uniqueIndex("users_stripe_customer_id_unique").on(table.stripeCustomerId),
	uniqueIndex("users_email_unique").on(table.email),
]);

export const devices = sqliteTable("devices", {
	id: text().primaryKey().notNull(),
	userId: text("user_id").notNull().references(() => users.id),
	deviceFingerprint: text("device_fingerprint").notNull(),
	deviceName: text("device_name"),
	createdAt: integer("created_at").notNull(),
	lastSeenAt: integer("last_seen_at").notNull(),
});

export const subscriptions = sqliteTable("subscriptions", {
	id: text().primaryKey().notNull(),
	userId: text("user_id").notNull().references(() => users.id),
	stripeSubscriptionId: text("stripe_subscription_id").notNull(),
	plan: text().default("pro"),
	status: text().notNull(),
	currentPeriodEnd: integer("current_period_end").notNull(),
	activeDeviceId: text("active_device_id").references(() => devices.id),
	activeDeviceId2: text("active_device_id_2").references(() => devices.id),
	createdAt: integer("created_at").notNull(),
	updatedAt: integer("updated_at").notNull(),
},
(table) => [
	uniqueIndex("subscriptions_stripe_subscription_id_unique").on(table.stripeSubscriptionId),
]);

export const deviceTransfers = sqliteTable("device_transfers", {
	id: text().primaryKey().notNull(),
	subscriptionId: text("subscription_id").notNull().references(() => subscriptions.id),
	fromDeviceId: text("from_device_id").references(() => devices.id),
	toDeviceId: text("to_device_id").notNull().references(() => devices.id),
	createdAt: integer("created_at").notNull(),
});

export const authSessions = sqliteTable("auth_sessions", {
	id: text().primaryKey().notNull(),
	userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" } ),
	sessionToken: text("session_token").notNull(),
	expires: integer().notNull(),
},
(table) => [
	uniqueIndex("auth_sessions_session_token_unique").on(table.sessionToken),
]);

export const refreshTokens = sqliteTable("refresh_tokens", {
	id: text().primaryKey().notNull(),
	userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" } ),
	tokenHash: text("token_hash").notNull(),
	expiresAt: integer("expires_at").notNull(),
	createdAt: integer("created_at").notNull(),
},
(table) => [
	uniqueIndex("refresh_tokens_token_hash_unique").on(table.tokenHash),
]);

export const waitlistEntries = sqliteTable("waitlist_entries", {
	id: text().primaryKey().notNull(),
	email: text().notNull(),
	createdAt: integer("created_at").notNull(),
},
(table) => [
	uniqueIndex("waitlist_entries_email_unique").on(table.email),
]);

export const oauthAccounts = sqliteTable("oauth_accounts", {
	id: text().primaryKey().notNull(),
	userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" } ),
	provider: text().notNull(),
	providerAccountId: text("provider_account_id").notNull(),
	createdAt: integer("created_at").notNull(),
});

