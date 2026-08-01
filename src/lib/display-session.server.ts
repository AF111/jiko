import { ORPCError } from '@orpc/server';
import { and, eq, lte } from 'drizzle-orm';
import { ulid } from 'ulidx';
import { db } from '#/db';
import { displaySessions } from '#/db/schema';
import {
	randomHex,
	sha256,
	usesSecureCustomerCookie,
} from '#/lib/customer-session.server';

export type DisplayRequestContext = {
	headers: Headers;
	responseHeaders?: Headers;
};

const DISPLAY_SESSION_SECONDS = 60 * 60 * 24 * 180;
const DISPLAY_SESSION_MILLISECONDS = DISPLAY_SESSION_SECONDS * 1_000;
const DISPLAY_TOUCH_MILLISECONDS = 60 * 60 * 24 * 7 * 1_000;

function cookieName(context: DisplayRequestContext, displayTokenId: string) {
	const base = `jiko_display_${displayTokenId}`;
	return usesSecureCustomerCookie(context) ? `__Host-${base}` : base;
}

function cookieValue(context: DisplayRequestContext, displayTokenId: string) {
	const expected = cookieName(context, displayTokenId);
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
	context: DisplayRequestContext,
	displayTokenId: string,
	value: string,
	maxAgeSeconds: number,
) {
	const attributes = [
		`${cookieName(context, displayTokenId)}=${encodeURIComponent(value)}`,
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

function clearCookie(context: DisplayRequestContext, displayTokenId: string) {
	setCookie(context, displayTokenId, '', 0);
}

export async function createDisplaySession(
	context: DisplayRequestContext,
	displayTokenId: string,
) {
	const previous = cookieValue(context, displayTokenId);
	if (previous && /^[a-f0-9]{64}$/.test(previous))
		await db
			.delete(displaySessions)
			.where(eq(displaySessions.tokenHash, await sha256(previous)));
	const token = randomHex(32);
	const now = new Date();
	await db.insert(displaySessions).values({
		id: ulid(),
		displayTokenId,
		tokenHash: await sha256(token),
		createdAt: now,
		lastSeenAt: now,
		idleExpiresAt: new Date(now.getTime() + DISPLAY_SESSION_MILLISECONDS),
	});
	setCookie(context, displayTokenId, token, DISPLAY_SESSION_SECONDS);
}

export async function requireDisplaySession(
	context: DisplayRequestContext,
	displayTokenId: string,
) {
	context.responseHeaders?.set('Cache-Control', 'private, no-store, max-age=0');
	context.responseHeaders?.set('Vary', 'Cookie');
	const token = cookieValue(context, displayTokenId);
	if (!token || !/^[a-f0-9]{64}$/.test(token)) {
		clearCookie(context, displayTokenId);
		throw new ORPCError('UNAUTHORIZED', {
			message: 'Enter the display password to continue',
		});
	}
	const session = await db.query.displaySessions.findFirst({
		where: and(
			eq(displaySessions.displayTokenId, displayTokenId),
			eq(displaySessions.tokenHash, await sha256(token)),
		),
	});
	const now = new Date();
	if (!session || session.idleExpiresAt <= now) {
		if (session)
			await db
				.delete(displaySessions)
				.where(eq(displaySessions.id, session.id));
		clearCookie(context, displayTokenId);
		throw new ORPCError('UNAUTHORIZED', {
			message: 'Enter the display password to continue',
		});
	}
	if (
		now.getTime() - session.lastSeenAt.getTime() >=
		DISPLAY_TOUCH_MILLISECONDS
	) {
		await db
			.update(displaySessions)
			.set({
				lastSeenAt: now,
				idleExpiresAt: new Date(now.getTime() + DISPLAY_SESSION_MILLISECONDS),
			})
			.where(eq(displaySessions.id, session.id));
		setCookie(context, displayTokenId, token, DISPLAY_SESSION_SECONDS);
	}
	if (Math.random() < 0.01)
		await db
			.delete(displaySessions)
			.where(lte(displaySessions.idleExpiresAt, now));
	return session;
}
