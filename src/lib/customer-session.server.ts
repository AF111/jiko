import { env } from 'cloudflare:workers';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '#/db';
import { customerAccounts, customerSessions, customers } from '#/db/schema';
import {
	customerSessionDecision,
	newCustomerSessionWindow,
} from '#/lib/customer-ordering-policy';

export type CustomerRequestContext = {
	headers: Headers;
	responseHeaders?: Headers;
};

const CUSTOMER_COOKIE = 'jiko_customer_session';
const SECURE_CUSTOMER_COOKIE = `__Host-${CUSTOMER_COOKIE}`;
const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array) {
	return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function randomHex(byteLength: number) {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	return bytesToHex(bytes);
}

export function randomNumericCode(length = 6) {
	const bytes = new Uint32Array(1);
	crypto.getRandomValues(bytes);
	const maximum = 10 ** length;
	return String((bytes[0] ?? 0) % maximum).padStart(length, '0');
}

export async function sha256(value: string) {
	return bytesToHex(
		new Uint8Array(
			await crypto.subtle.digest('SHA-256', encoder.encode(value)),
		),
	);
}

export async function keyedHash(value: string) {
	const customerAuthSecret = (
		env as typeof env & { CUSTOMER_AUTH_SECRET?: string }
	).CUSTOMER_AUTH_SECRET;
	const secret = customerAuthSecret || env.BETTER_AUTH_SECRET;
	if (!secret || secret.length < 32)
		throw new Error(
			'CUSTOMER_AUTH_SECRET or BETTER_AUTH_SECRET must be at least 32 characters',
		);
	const key = await crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign'],
	);
	return bytesToHex(
		new Uint8Array(
			await crypto.subtle.sign('HMAC', key, encoder.encode(value)),
		),
	);
}

export function constantTimeEqual(left: string, right: string) {
	const length = Math.max(left.length, right.length);
	let difference = left.length ^ right.length;
	for (let index = 0; index < length; index += 1)
		difference |=
			(left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
	return difference === 0;
}

function requestHost(headers: Headers) {
	return (headers.get('host') ?? '').trim().toLowerCase();
}

function isLocalHost(host: string) {
	const hostname = host.startsWith('[')
		? host.slice(0, host.indexOf(']') + 1)
		: host.split(':')[0];
	return (
		!hostname ||
		hostname === 'localhost' ||
		hostname.endsWith('.localhost') ||
		hostname === '[::1]' ||
		hostname.startsWith('127.')
	);
}

export function usesSecureCustomerCookie(context: CustomerRequestContext) {
	const host = requestHost(context.headers);
	if (host && isLocalHost(host)) return false;
	const appEnvironment = env.APP_ENV?.trim().toLowerCase();
	if (
		appEnvironment === 'development' ||
		appEnvironment === 'dev' ||
		appEnvironment === 'test'
	)
		return false;
	if (
		appEnvironment === 'production' ||
		appEnvironment === 'prod' ||
		appEnvironment === 'staging'
	)
		return true;
	return !isLocalHost(host);
}

export function shouldLogNoopCustomerOtp(context: CustomerRequestContext) {
	const host = requestHost(context.headers);
	if (host && isLocalHost(host)) return true;
	const appEnvironment = env.APP_ENV?.trim().toLowerCase();
	if (appEnvironment === 'production' || appEnvironment === 'prod')
		return false;
	if (
		appEnvironment === 'development' ||
		appEnvironment === 'dev' ||
		appEnvironment === 'test' ||
		appEnvironment === 'staging'
	)
		return true;
	return isLocalHost(host);
}

function customerCookieName(context: CustomerRequestContext) {
	return usesSecureCustomerCookie(context)
		? SECURE_CUSTOMER_COOKIE
		: CUSTOMER_COOKIE;
}

function cookieValue(context: CustomerRequestContext) {
	const cookieName = customerCookieName(context);
	const headers = context.headers;
	const cookies = headers.get('cookie') ?? '';
	for (const pair of cookies.split(';')) {
		const [name, ...value] = pair.trim().split('=');
		if (name !== cookieName) continue;
		try {
			return decodeURIComponent(value.join('='));
		} catch {
			return null;
		}
	}
	return null;
}

function setCookie(
	context: CustomerRequestContext,
	value: string,
	maxAgeSeconds: number,
) {
	const secure = usesSecureCustomerCookie(context);
	const attributes = [
		`${customerCookieName(context)}=${encodeURIComponent(value)}`,
		'Path=/',
		'HttpOnly',
		'SameSite=Lax',
		`Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
		'Priority=High',
	];
	if (secure) attributes.push('Secure');
	if (maxAgeSeconds <= 0)
		attributes.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
	context.responseHeaders?.append('Set-Cookie', attributes.join('; '));
}

export function clearCustomerSessionCookie(context: CustomerRequestContext) {
	setCookie(context, '', 0);
}

export function setCustomerSessionCookie(
	context: CustomerRequestContext,
	token: string,
	maxAgeSeconds: number,
) {
	setCookie(context, token, maxAgeSeconds);
}

export async function currentCustomerSession(
	context: CustomerRequestContext,
	restaurantId: string,
) {
	const token = cookieValue(context);
	if (!token) return null;
	if (!/^[a-f0-9]{64}$/.test(token)) {
		clearCustomerSessionCookie(context);
		return null;
	}
	const tokenHash = await sha256(token);
	const session = await db.query.customerSessions.findFirst({
		where: eq(customerSessions.tokenHash, tokenHash),
	});
	if (!session) {
		clearCustomerSessionCookie(context);
		return null;
	}
	const decision = customerSessionDecision(session);
	if (!decision.valid) {
		clearCustomerSessionCookie(context);
		return null;
	}
	const account = await db.query.customerAccounts.findFirst({
		where: and(
			eq(customerAccounts.id, session.accountId),
			eq(customerAccounts.status, 'active'),
		),
	});
	if (!account) {
		clearCustomerSessionCookie(context);
		return null;
	}
	const customer = await db.query.customers.findFirst({
		where: and(
			eq(customers.restaurantId, restaurantId),
			eq(customers.accountId, account.id),
		),
	});
	if (decision.shouldRefresh && context.responseHeaders) {
		await db
			.update(customerSessions)
			.set({
				lastSeenAt: decision.nextLastSeenAt,
				idleExpiresAt: decision.nextIdleExpiresAt,
			})
			.where(eq(customerSessions.id, session.id));
		setCustomerSessionCookie(context, token, decision.cookieMaxAgeSeconds);
	}
	return { session, account, customer: customer ?? null };
}

export async function createCustomerSession({
	context,
	accountId,
}: {
	context: CustomerRequestContext;
	accountId: string;
}) {
	const previousToken = cookieValue(context);
	if (previousToken && /^[a-f0-9]{64}$/.test(previousToken))
		await db
			.update(customerSessions)
			.set({ revokedAt: new Date() })
			.where(
				and(
					eq(customerSessions.tokenHash, await sha256(previousToken)),
					isNull(customerSessions.revokedAt),
				),
			);
	const token = randomHex(32);
	const tokenHash = await sha256(token);
	const window = newCustomerSessionWindow();
	await db.insert(customerSessions).values({
		tokenHash,
		accountId,
		createdAt: window.createdAt,
		lastSeenAt: window.lastSeenAt,
		idleExpiresAt: window.idleExpiresAt,
		absoluteExpiresAt: window.absoluteExpiresAt,
	});
	setCustomerSessionCookie(
		context,
		token,
		Math.floor(
			(window.idleExpiresAt.getTime() - window.createdAt.getTime()) / 1_000,
		),
	);
}

export async function revokeCurrentCustomerSession(
	context: CustomerRequestContext,
) {
	const token = cookieValue(context);
	if (token && /^[a-f0-9]{64}$/.test(token))
		await db
			.update(customerSessions)
			.set({ revokedAt: new Date() })
			.where(eq(customerSessions.tokenHash, await sha256(token)));
	clearCustomerSessionCookie(context);
}
