import { and, eq, inArray } from 'drizzle-orm';
import { db } from '#/db';
import {
	customerOrderRequests,
	discountBranches,
	expenses,
	itemBranches,
	ledgerEntries,
	ledgerTransactions,
	notifications,
	orderLineRefunds,
	orderPayments,
	orderRefunds,
	orders,
	restaurantMemberBranches,
	restaurants,
} from '#/db/schema';

export async function deleteBranchAndOperationalData(
	branchId: string,
	businessId: string,
) {
	const eligibleBranchIds = db
		.select({ id: restaurants.id })
		.from(restaurants)
		.where(
			and(
				eq(restaurants.id, branchId),
				eq(restaurants.parentRestaurantId, businessId),
				eq(restaurants.isPrimary, false),
			),
		);
	const branchOrderIds = db
		.select({ id: orders.id })
		.from(orders)
		.where(inArray(orders.restaurantId, eligibleBranchIds));
	const branchLedgerTransactionIds = db
		.select({ id: ledgerTransactions.id })
		.from(ledgerTransactions)
		.where(inArray(ledgerTransactions.restaurantId, eligibleBranchIds));

	// Financial rows with restrictive foreign keys must be removed before their
	// orders and branch. Shared catalog records are deliberately not touched.
	await db.batch([
		db
			.delete(ledgerEntries)
			.where(inArray(ledgerEntries.transactionId, branchLedgerTransactionIds)),
		db
			.delete(ledgerTransactions)
			.where(inArray(ledgerTransactions.restaurantId, eligibleBranchIds)),
		db
			.delete(orderLineRefunds)
			.where(inArray(orderLineRefunds.restaurantId, eligibleBranchIds)),
		db
			.delete(orderRefunds)
			.where(inArray(orderRefunds.restaurantId, eligibleBranchIds)),
		db
			.delete(orderPayments)
			.where(inArray(orderPayments.restaurantId, eligibleBranchIds)),
		db
			.delete(expenses)
			.where(inArray(expenses.restaurantId, eligibleBranchIds)),
		db
			.delete(customerOrderRequests)
			.where(inArray(customerOrderRequests.orderId, branchOrderIds)),
		db.delete(orders).where(inArray(orders.restaurantId, eligibleBranchIds)),
		db
			.delete(itemBranches)
			.where(inArray(itemBranches.restaurantId, eligibleBranchIds)),
		db
			.delete(discountBranches)
			.where(inArray(discountBranches.restaurantId, eligibleBranchIds)),
		db
			.delete(restaurantMemberBranches)
			.where(inArray(restaurantMemberBranches.restaurantId, eligibleBranchIds)),
		db
			.delete(notifications)
			.where(inArray(notifications.branchId, eligibleBranchIds)),
		db
			.delete(restaurants)
			.where(
				and(
					eq(restaurants.id, branchId),
					eq(restaurants.parentRestaurantId, businessId),
					eq(restaurants.isPrimary, false),
				),
			),
	]);
	const remaining = await db.query.restaurants.findFirst({
		where: eq(restaurants.id, branchId),
		columns: { id: true },
	});
	if (remaining)
		throw new Error('Branch changed before it could be deleted. Try again.');
}
