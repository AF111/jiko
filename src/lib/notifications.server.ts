import { ulid } from 'ulidx';
import { db } from '#/db';
import { notifications } from '#/db/schema';

export type NotificationType =
	| 'order.created'
	| 'order.payment_confirmed'
	| 'order.cancelled'
	| 'system';

export type NotificationInput = {
	restaurantId: string;
	branchId?: string | null;
	type: NotificationType;
	title: string;
	message: string;
	entityType?: string | null;
	entityId?: string | null;
	data?: Record<string, unknown>;
	dedupeKey?: string | null;
};

export async function createNotification(input: NotificationInput) {
	const id = ulid();
	await db
		.insert(notifications)
		.values({
			id,
			restaurantId: input.restaurantId,
			branchId: input.branchId ?? null,
			type: input.type,
			title: input.title,
			message: input.message,
			entityType: input.entityType ?? null,
			entityId: input.entityId ?? null,
			data: JSON.stringify(input.data ?? {}),
			dedupeKey: input.dedupeKey ?? null,
		})
		.onConflictDoNothing();
	return id;
}

export function notificationData(value: string): Record<string, unknown> {
	try {
		const parsed: unknown = JSON.parse(value);
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

export function notifyNewOrder(input: {
	restaurantId: string;
	branchId: string;
	orderId: string;
	orderRef: string;
	source: 'customer' | 'pos' | 'api';
}) {
	return createNotification({
		restaurantId: input.restaurantId,
		branchId: input.branchId,
		type: 'order.created',
		title: 'New order',
		message: `Order ${input.orderRef} was placed`,
		entityType: 'order',
		entityId: input.orderId,
		data: { orderRef: input.orderRef, source: input.source },
		dedupeKey: `order.created:${input.orderId}`,
	});
}
