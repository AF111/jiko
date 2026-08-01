import { ORPCError } from '@orpc/server';
import { and, eq, exists, notExists } from 'drizzle-orm';
import { db } from '#/db';
import { customers, orders } from '#/db/schema';

export const CUSTOMER_HAS_ORDERS_DELETE_MESSAGE =
	'Customers with pending or existing orders cannot be deleted. Ban the customer instead.';

export function customerHasOrders(customerId = customers.id) {
	return exists(
		db
			.select({ id: orders.id })
			.from(orders)
			.where(eq(orders.customerId, customerId)),
	);
}

export async function deleteCustomerRecord({
	customerId,
	restaurantId,
	requireCreatedByUserId,
}: {
	customerId: string;
	restaurantId: string;
	requireCreatedByUserId?: string;
}) {
	const deleted = await db
		.delete(customers)
		.where(
			and(
				eq(customers.id, customerId),
				eq(customers.restaurantId, restaurantId),
				requireCreatedByUserId
					? eq(customers.createdByUserId, requireCreatedByUserId)
					: undefined,
				notExists(
					db
						.select({ id: orders.id })
						.from(orders)
						.where(eq(orders.customerId, customers.id)),
				),
			),
		)
		.returning({ id: customers.id });
	if (deleted[0]) return deleted[0];

	const customer = await db.query.customers.findFirst({
		where: and(
			eq(customers.id, customerId),
			eq(customers.restaurantId, restaurantId),
		),
	});
	if (!customer)
		throw new ORPCError('NOT_FOUND', { message: 'Customer not found' });
	if (
		requireCreatedByUserId &&
		customer.createdByUserId !== requireCreatedByUserId
	)
		throw new ORPCError('FORBIDDEN', {
			message: 'Cashiers can delete only customers they created',
		});
	throw new ORPCError('CONFLICT', {
		message: CUSTOMER_HAS_ORDERS_DELETE_MESSAGE,
	});
}
