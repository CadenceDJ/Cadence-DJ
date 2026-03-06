import { relations } from "drizzle-orm/relations";
import { users, passwordResetTokens, devices, subscriptions, deviceTransfers, authSessions, refreshTokens, oauthAccounts } from "./schema";

export const passwordResetTokensRelations = relations(passwordResetTokens, ({one}) => ({
	user: one(users, {
		fields: [passwordResetTokens.userId],
		references: [users.id]
	}),
}));

export const usersRelations = relations(users, ({many}) => ({
	passwordResetTokens: many(passwordResetTokens),
	devices: many(devices),
	subscriptions: many(subscriptions),
	authSessions: many(authSessions),
	refreshTokens: many(refreshTokens),
	oauthAccounts: many(oauthAccounts),
}));

export const devicesRelations = relations(devices, ({one, many}) => ({
	user: one(users, {
		fields: [devices.userId],
		references: [users.id]
	}),
	subscriptions: many(subscriptions),
	deviceTransfers_toDeviceId: many(deviceTransfers, {
		relationName: "deviceTransfers_toDeviceId_devices_id"
	}),
	deviceTransfers_fromDeviceId: many(deviceTransfers, {
		relationName: "deviceTransfers_fromDeviceId_devices_id"
	}),
}));

export const subscriptionsRelations = relations(subscriptions, ({one, many}) => ({
	device: one(devices, {
		fields: [subscriptions.activeDeviceId],
		references: [devices.id]
	}),
	user: one(users, {
		fields: [subscriptions.userId],
		references: [users.id]
	}),
	deviceTransfers: many(deviceTransfers),
}));

export const deviceTransfersRelations = relations(deviceTransfers, ({one}) => ({
	device_toDeviceId: one(devices, {
		fields: [deviceTransfers.toDeviceId],
		references: [devices.id],
		relationName: "deviceTransfers_toDeviceId_devices_id"
	}),
	device_fromDeviceId: one(devices, {
		fields: [deviceTransfers.fromDeviceId],
		references: [devices.id],
		relationName: "deviceTransfers_fromDeviceId_devices_id"
	}),
	subscription: one(subscriptions, {
		fields: [deviceTransfers.subscriptionId],
		references: [subscriptions.id]
	}),
}));

export const authSessionsRelations = relations(authSessions, ({one}) => ({
	user: one(users, {
		fields: [authSessions.userId],
		references: [users.id]
	}),
}));

export const refreshTokensRelations = relations(refreshTokens, ({one}) => ({
	user: one(users, {
		fields: [refreshTokens.userId],
		references: [users.id]
	}),
}));

export const oauthAccountsRelations = relations(oauthAccounts, ({one}) => ({
	user: one(users, {
		fields: [oauthAccounts.userId],
		references: [users.id]
	}),
}));