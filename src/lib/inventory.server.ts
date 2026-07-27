import { and, eq, exists, gte, sql } from 'drizzle-orm';
import { db } from '#/db';
import { itemBranches, items } from '#/db/schema';

/**
 * Returns a pair of D1 statements that either deduct stock together or abort
 * the surrounding batch. The first statement deliberately writes NULL to a
 * NOT NULL column when the assignment disappeared, tracking was disabled, or
 * stock changed after order resolution.
 */
export function guardedInventoryDeduction({
	assignmentId,
	itemId,
	branchId,
	quantity,
}: {
	assignmentId: string;
	itemId: string;
	branchId: string;
	quantity: number;
}) {
	const assignmentCanFulfil = exists(
		db
			.select({ id: itemBranches.id })
			.from(itemBranches)
			.where(
				and(
					eq(itemBranches.id, assignmentId),
					eq(itemBranches.itemId, itemId),
					eq(itemBranches.restaurantId, branchId),
					eq(itemBranches.trackInventory, true),
					gte(itemBranches.stock, quantity),
				),
			),
	);
	return [
		db
			.update(items)
			.set({
				stock: sql<number>`case when ${assignmentCanFulfil} then ${items.stock} else null end`,
			})
			.where(eq(items.id, itemId)),
		db
			.update(itemBranches)
			.set({ stock: sql`${itemBranches.stock} - ${quantity}` })
			.where(
				and(
					eq(itemBranches.id, assignmentId),
					eq(itemBranches.itemId, itemId),
					eq(itemBranches.restaurantId, branchId),
					eq(itemBranches.trackInventory, true),
				),
			),
	] as const;
}
