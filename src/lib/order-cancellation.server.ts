import { and, eq, sql } from 'drizzle-orm';
import { db } from '#/db';
import {
	discounts,
	itemBranches,
	orderLines,
	orders,
	paymentIntents,
} from '#/db/schema';
import { customerOrderCancellationAvailability } from './business-rules';

export async function cancelCustomerOrderRecord(
	order: typeof orders.$inferSelect,
) {
	const availability = customerOrderCancellationAvailability({
		orderStatus: order.status,
		paymentStatus: order.paymentStatus,
		kitchenStatus: order.kitchenStatus,
	});
	if (!availability.allowed)
		throw new Error(
			availability.reason ?? 'This order can no longer be cancelled',
		);

	const stockReturns = new Map<string, number>();
	if (order.inventoryCommitted) {
		const lines = await db
			.select({
				itemId: orderLines.itemId,
				quantity: orderLines.quantity,
				inventoryTracked: orderLines.inventoryTracked,
			})
			.from(orderLines)
			.where(eq(orderLines.orderId, order.id));
		for (const line of lines) {
			if (!line.itemId || !line.inventoryTracked) continue;
			stockReturns.set(
				line.itemId,
				(stockReturns.get(line.itemId) ?? 0) + line.quantity,
			);
		}
	}

	const orderStateMatches = and(
		eq(orders.status, order.status),
		eq(orders.paymentStatus, order.paymentStatus),
		order.kitchenStatus === null
			? sql`${orders.kitchenStatus} is null`
			: eq(orders.kitchenStatus, order.kitchenStatus),
		eq(orders.inventoryCommitted, order.inventoryCommitted),
		eq(orders.updatedAt, order.updatedAt),
	);
	try {
		await db.batch([
			db
				.update(orders)
				.set({
					status: sql<'cancelled'>`case when ${orderStateMatches} then 'cancelled' else null end`,
					completedAt: null,
					inventoryCommitted: false,
					updatedAt: new Date(),
				})
				.where(
					and(
						eq(orders.id, order.id),
						eq(orders.restaurantId, order.restaurantId),
					),
				),
			...[...stockReturns].map(([itemId, quantity]) =>
				db
					.update(itemBranches)
					.set({ stock: sql`${itemBranches.stock} + ${quantity}` })
					.where(
						and(
							eq(itemBranches.restaurantId, order.restaurantId),
							eq(itemBranches.itemId, itemId),
						),
					),
			),
			...(order.discountId
				? [
						db
							.update(discounts)
							.set({
								usageCount: sql`max(0, ${discounts.usageCount} - 1)`,
							})
							.where(eq(discounts.id, order.discountId)),
					]
				: []),
			db
				.update(paymentIntents)
				.set({ status: 'cancelled' })
				.where(
					and(
						eq(paymentIntents.orderId, order.id),
						eq(paymentIntents.status, 'pending'),
					),
				),
		]);
	} catch (cause) {
		throw new Error(
			'This order changed while you were cancelling it. Refresh and try again',
			{ cause },
		);
	}
	return { id: order.id, status: 'cancelled' as const };
}
