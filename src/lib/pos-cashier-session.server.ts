import { and, eq, isNull } from 'drizzle-orm';
import { db } from '#/db';
import { posCashierSessions } from '#/db/schema';
import {
	randomHex,
	sha256,
	usesSecureCustomerCookie,
} from '#/lib/customer-session.server';

type RequestContext = { headers: Headers; responseHeaders?: Headers };

const COOKIE = 'jiko_pos_cashier';
const SECURE_COOKIE = `__Host-${COOKIE}`;
const SESSION_IDLE_SECONDS = 60 * 60 * 2;
const SESSION_ABSOLUTE_MS = 60 * 60 * 12 * 1_000;
const TOUCH_MS = 15 * 60 * 1_000;

function cookieName(context: RequestContext) {
	return usesSecureCustomerCookie(context) ? SECURE_COOKIE : COOKIE;
}

function readCookie(context: RequestContext) {
	const expected = cookieName(context);
	for (const part of (context.headers.get('cookie') ?? '').split(/;\s*/)) {
		const equalAt = part.indexOf('=');
		if (equalAt < 0 || part.slice(0, equalAt) !== expected) continue;
		try {
			return decodeURIComponent(part.slice(equalAt + 1));
		} catch {
			return null;
		}
	}
	return null;
}

function writeCookie(context: RequestContext, value: string, maxAge: number) {
	const attributes = [
		`${cookieName(context)}=${encodeURIComponent(value)}`,
		'Path=/',
		'HttpOnly',
		'SameSite=Strict',
		`Max-Age=${Math.max(0, Math.floor(maxAge))}`,
		'Priority=High',
	];
	if (usesSecureCustomerCookie(context)) attributes.push('Secure');
	if (maxAge <= 0) attributes.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
	context.responseHeaders?.append('Set-Cookie', attributes.join('; '));
}

export function clearCashierSessionCookie(context: RequestContext) {
	writeCookie(context, '', 0);
}

export async function issueCashierSession(
	context: RequestContext,
	input: { terminalId: string; restaurantId: string; cashierId: string },
) {
	const token = randomHex(32);
	const now = new Date();
	const expiresAt = new Date(now.getTime() + SESSION_IDLE_SECONDS * 1_000);
	const session = {
		id: crypto.randomUUID(),
		terminalId: input.terminalId,
		restaurantId: input.restaurantId,
		cashierId: input.cashierId,
		tokenHash: await sha256(token),
		createdAt: now,
		lastSeenAt: now,
		expiresAt,
	};
	await db.batch([
		db
			.update(posCashierSessions)
			.set({ revokedAt: now })
			.where(
				and(
					eq(posCashierSessions.terminalId, input.terminalId),
					eq(posCashierSessions.restaurantId, input.restaurantId),
					isNull(posCashierSessions.revokedAt),
				),
			),
		db.insert(posCashierSessions).values(session),
	]);
	writeCookie(context, token, SESSION_IDLE_SECONDS);
}

export async function currentCashierSession(
	context: RequestContext,
	terminalId: string,
	restaurantId: string,
) {
	const token = readCookie(context);
	if (!token || !/^[a-f0-9]{64}$/.test(token)) {
		if (token) clearCashierSessionCookie(context);
		return null;
	}
	const session = await db.query.posCashierSessions.findFirst({
		where: and(
			eq(posCashierSessions.tokenHash, await sha256(token)),
			eq(posCashierSessions.terminalId, terminalId),
			eq(posCashierSessions.restaurantId, restaurantId),
		),
	});
	const now = new Date();
	const absoluteExpiresAt = session
		? new Date(session.createdAt.getTime() + SESSION_ABSOLUTE_MS)
		: null;
	if (
		!session ||
		session.revokedAt ||
		session.expiresAt <= now ||
		(absoluteExpiresAt !== null && absoluteExpiresAt <= now)
	) {
		if (session && !session.revokedAt)
			await db
				.update(posCashierSessions)
				.set({ revokedAt: now })
				.where(eq(posCashierSessions.id, session.id));
		clearCashierSessionCookie(context);
		return null;
	}
	if (now.getTime() - session.lastSeenAt.getTime() >= TOUCH_MS) {
		const expiresAt = new Date(
			Math.min(
				now.getTime() + SESSION_IDLE_SECONDS * 1_000,
				absoluteExpiresAt?.getTime() ?? now.getTime(),
			),
		);
		await db
			.update(posCashierSessions)
			.set({
				lastSeenAt: now,
				expiresAt,
			})
			.where(eq(posCashierSessions.id, session.id));
		writeCookie(
			context,
			token,
			Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 1_000)),
		);
	}
	return session;
}

export async function revokeCurrentCashierSession(
	context: RequestContext,
	terminalId: string,
	restaurantId: string,
) {
	const session = await currentCashierSession(
		context,
		terminalId,
		restaurantId,
	);
	if (session)
		await db
			.update(posCashierSessions)
			.set({ revokedAt: new Date() })
			.where(eq(posCashierSessions.id, session.id));
	clearCashierSessionCookie(context);
}
