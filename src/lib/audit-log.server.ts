import { env } from 'cloudflare:workers';
import { ulid } from 'ulidx';
import { db } from '#/db';
import { auditLogs } from '#/db/schema';

export type AuditActorType = 'staff' | 'customer' | 'api' | 'system';

export type AuditLogInput = {
	restaurantId: string;
	branchId?: string | null;
	actorUserId?: string | null;
	actorType: AuditActorType;
	action: string;
	entityType: string;
	entityId?: string | null;
	metadata?: Record<string, unknown>;
	headers?: Headers;
};

function requestIp(headers?: Headers) {
	if (!headers) return null;
	const cloudflareIp = headers.get('cf-connecting-ip')?.trim();
	if (cloudflareIp) return cloudflareIp;
	return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
}

async function hashRequestIp(headers?: Headers) {
	const ip = requestIp(headers);
	if (!ip) return null;
	const secret = env.BETTER_AUTH_SECRET?.trim();
	if (!secret) return null;
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign'],
	);
	const digest = await crypto.subtle.sign(
		'HMAC',
		key,
		new TextEncoder().encode(ip),
	);
	return [...new Uint8Array(digest)]
		.map((value) => value.toString(16).padStart(2, '0'))
		.join('');
}

/**
 * Writes an immutable, server-attributed audit event.
 *
 * Actor IDs, tenant IDs, and branch IDs must come from an authenticated server
 * workspace or another trusted server-side identity. Never pass client supplied
 * identity fields into this helper.
 */
export async function writeAuditLog(input: AuditLogInput) {
	await db.insert(auditLogs).values({
		id: ulid(),
		restaurantId: input.restaurantId,
		branchId: input.branchId ?? null,
		actorUserId: input.actorUserId ?? null,
		actorType: input.actorType,
		action: input.action,
		entityType: input.entityType,
		entityId: input.entityId ?? null,
		metadata: JSON.stringify(input.metadata ?? {}),
		ipHash: await hashRequestIp(input.headers),
	});
}

/**
 * Records audit evidence without turning an otherwise successful business
 * mutation into an error when the audit sink is temporarily unavailable.
 *
 * Do not include secrets, credentials, tokens, PINs, or raw customer contact
 * details in `metadata`.
 */
export async function writeAuditLogBestEffort(input: AuditLogInput) {
	try {
		await writeAuditLog(input);
	} catch {
		console.error('[Jiko] Unable to persist audit event', {
			action: input.action,
			entityType: input.entityType,
			entityId: input.entityId ?? null,
		});
	}
}

export function auditMetadata(value: string): Record<string, unknown> {
	try {
		const parsed: unknown = JSON.parse(value);
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}
