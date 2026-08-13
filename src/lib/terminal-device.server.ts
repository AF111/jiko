import { ORPCError } from '@orpc/server';
import { and, eq, isNull, or } from 'drizzle-orm';
import { db } from '#/db';
import {
	posCashierSessions,
	posDeviceRegistrations,
	posTerminals,
	restaurants,
} from '#/db/schema';
import {
	randomHex,
	sha256,
	usesSecureCustomerCookie,
} from '#/lib/customer-session.server';
import type { TerminalDeviceInfo } from '#/lib/terminal-device-info';

export type TerminalDeviceRequestContext = {
	headers: Headers;
	responseHeaders?: Headers;
};

const TERMINAL_DEVICE_COOKIE = 'jiko_pos_device';
const SECURE_TERMINAL_DEVICE_COOKIE = `__Host-${TERMINAL_DEVICE_COOKIE}`;
const TERMINAL_DEVICE_SECONDS = 60 * 60 * 24 * 90;
const TERMINAL_DEVICE_MILLISECONDS = TERMINAL_DEVICE_SECONDS * 1_000;
const TERMINAL_TOUCH_MILLISECONDS = 15 * 60 * 1_000;
const TERMINAL_ROTATION_MILLISECONDS = 30 * 24 * 60 * 60 * 1_000;

function cookieName(context: TerminalDeviceRequestContext) {
	return usesSecureCustomerCookie(context)
		? SECURE_TERMINAL_DEVICE_COOKIE
		: TERMINAL_DEVICE_COOKIE;
}

function cookieValue(context: TerminalDeviceRequestContext) {
	const expected = cookieName(context);
	for (const pair of (context.headers.get('cookie') ?? '').split(';')) {
		const [name, ...value] = pair.trim().split('=');
		if (name !== expected) continue;
		try {
			return decodeURIComponent(value.join('='));
		} catch {
			return null;
		}
	}
	return null;
}

function setCookie(
	context: TerminalDeviceRequestContext,
	value: string,
	maxAgeSeconds: number,
) {
	const attributes = [
		`${cookieName(context)}=${encodeURIComponent(value)}`,
		'Path=/',
		'HttpOnly',
		'SameSite=Strict',
		`Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
		'Priority=High',
	];
	if (usesSecureCustomerCookie(context)) attributes.push('Secure');
	if (maxAgeSeconds <= 0)
		attributes.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
	context.responseHeaders?.append('Set-Cookie', attributes.join('; '));
}

export function clearTerminalDeviceCookie(
	context: TerminalDeviceRequestContext,
) {
	setCookie(context, '', 0);
}

export async function issueTerminalDeviceRegistration(
	terminalId: string,
	device: TerminalDeviceInfo,
	clientIpHash: string,
) {
	const token = randomHex(32);
	const now = new Date();
	const registration = {
		id: crypto.randomUUID(),
		terminalId,
		tokenHash: await sha256(token),
		createdAt: now,
		lastSeenAt: now,
		expiresAt: new Date(now.getTime() + TERMINAL_DEVICE_MILLISECONDS),
		...device,
		clientIpHash,
	};
	return { registration, token };
}

export function setTerminalDeviceCookie(
	context: TerminalDeviceRequestContext,
	token: string,
) {
	setCookie(context, token, TERMINAL_DEVICE_SECONDS);
}

export type TerminalDeviceRegistration = {
	registrationId: string;
	terminal: {
		id: string;
		code: string;
		name: string;
		branchId: string;
		restaurantId: string;
	};
	branch: { id: string; name: string };
	business: { id: string; name: string; logoUrl: string | null };
};

export type TerminalDeviceRegistrationResult =
	| ({ registered: true } & TerminalDeviceRegistration)
	| {
			registered: false;
			reason: 'missing' | 'invalid' | 'revoked' | 'disabled';
	  };

async function revokeTerminalIdentity(
	registrationId: string,
	terminalId: string,
	revokedAt: Date,
) {
	await db.batch([
		db
			.update(posDeviceRegistrations)
			.set({ revokedAt })
			.where(
				and(
					eq(posDeviceRegistrations.id, registrationId),
					isNull(posDeviceRegistrations.revokedAt),
				),
			),
		db
			.update(posCashierSessions)
			.set({ revokedAt })
			.where(
				and(
					eq(posCashierSessions.terminalId, terminalId),
					isNull(posCashierSessions.revokedAt),
				),
			),
	]);
}

export async function currentTerminalDeviceRegistration(
	context: TerminalDeviceRequestContext,
): Promise<TerminalDeviceRegistrationResult> {
	context.responseHeaders?.set('Cache-Control', 'private, no-store, max-age=0');
	context.responseHeaders?.set('Vary', 'Cookie');
	const token = cookieValue(context);
	if (!token) return { registered: false, reason: 'missing' };
	if (!/^[a-f0-9]{64}$/.test(token)) {
		clearTerminalDeviceCookie(context);
		return { registered: false, reason: 'invalid' };
	}
	const registration = await db.query.posDeviceRegistrations.findFirst({
		where: eq(posDeviceRegistrations.tokenHash, await sha256(token)),
	});
	const now = new Date();
	if (!registration) {
		clearTerminalDeviceCookie(context);
		return { registered: false, reason: 'invalid' };
	}
	if (registration.revokedAt) {
		clearTerminalDeviceCookie(context);
		return { registered: false, reason: 'revoked' };
	}
	if (registration.expiresAt <= now) {
		await revokeTerminalIdentity(registration.id, registration.terminalId, now);
		clearTerminalDeviceCookie(context);
		return { registered: false, reason: 'invalid' };
	}
	const terminal = await db.query.posTerminals.findFirst({
		where: eq(posTerminals.id, registration.terminalId),
	});
	if (!terminal?.enabled || terminal.deletedAt) {
		await revokeTerminalIdentity(registration.id, registration.terminalId, now);
		clearTerminalDeviceCookie(context);
		return { registered: false, reason: 'disabled' };
	}
	const branch = await db.query.restaurants.findFirst({
		where: and(
			eq(restaurants.id, terminal.branchId),
			or(
				eq(restaurants.id, terminal.restaurantId),
				eq(restaurants.parentRestaurantId, terminal.restaurantId),
			),
			isNull(restaurants.disabledAt),
		),
	});
	const business = await db.query.restaurants.findFirst({
		where: and(
			eq(restaurants.id, terminal.restaurantId),
			isNull(restaurants.parentRestaurantId),
			isNull(restaurants.disabledAt),
		),
	});
	if (!branch || !business) {
		await revokeTerminalIdentity(registration.id, terminal.id, now);
		clearTerminalDeviceCookie(context);
		return { registered: false, reason: 'disabled' };
	}
	let registrationId = registration.id;
	if (
		now.getTime() - registration.createdAt.getTime() >=
		TERMINAL_ROTATION_MILLISECONDS
	) {
		const rotated = await issueTerminalDeviceRegistration(
			terminal.id,
			{
				deviceType: registration.deviceType,
				platform: registration.platform,
				platformVersion: registration.platformVersion,
				browser: registration.browser,
				browserVersion: registration.browserVersion,
				model: registration.model,
				userAgent: registration.userAgent,
				clientMetadata: registration.clientMetadata,
			},
			registration.clientIpHash,
		);
		await db.batch([
			db
				.update(posDeviceRegistrations)
				.set({ revokedAt: now })
				.where(eq(posDeviceRegistrations.id, registration.id)),
			db.insert(posDeviceRegistrations).values(rotated.registration),
		]);
		registrationId = rotated.registration.id;
		setCookie(context, rotated.token, TERMINAL_DEVICE_SECONDS);
	} else if (
		now.getTime() - registration.lastSeenAt.getTime() >=
		TERMINAL_TOUCH_MILLISECONDS
	) {
		const expiresAt = new Date(now.getTime() + TERMINAL_DEVICE_MILLISECONDS);
		await db
			.update(posDeviceRegistrations)
			.set({ lastSeenAt: now, expiresAt })
			.where(eq(posDeviceRegistrations.id, registration.id));
		setCookie(context, token, TERMINAL_DEVICE_SECONDS);
	}
	return {
		registered: true,
		registrationId,
		terminal: {
			id: terminal.id,
			code: terminal.code,
			name: terminal.name,
			branchId: terminal.branchId,
			restaurantId: terminal.restaurantId,
		},
		branch: { id: branch.id, name: branch.name },
		business: {
			id: business.id,
			name: business.name,
			logoUrl: business.logoUrl,
		},
	};
}

export async function requireTerminalDeviceRegistration(
	context: TerminalDeviceRequestContext,
) {
	const registration = await currentTerminalDeviceRegistration(context);
	if (!registration.registered)
		throw new ORPCError('UNAUTHORIZED', {
			message: 'Activate this terminal to use the POS',
		});
	return registration;
}
