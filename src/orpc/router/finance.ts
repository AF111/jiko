import { ORPCError, os } from '@orpc/server';
import {
	and,
	count,
	desc,
	eq,
	gte,
	inArray,
	isNotNull,
	isNull,
	lt,
	lte,
	ne,
	or,
	sql,
	sum,
} from 'drizzle-orm';
import { ulid } from 'ulidx';
import { z } from 'zod';
import { db } from '#/db';
import { users } from '#/db/auth-schema';
import {
	discounts,
	expensePaymentMethods,
	expenses,
	itemBranches,
	items,
	orderLineRefunds,
	orderLines,
	orderPayments,
	orders,
	restaurants,
} from '#/db/schema';
import {
	expenseCategories,
	expenseClassification,
	resolvedBranchScopeIds,
	resolvedIsoDateRange,
	toMinorUnits,
} from '#/lib/business-rules';
import {
	buildDailyReport,
	costOfGoodsSoldSummary,
	expenseTotals,
	financialSummary,
	mergeCountRows,
	reportItemKey,
	reportNumber,
} from '#/lib/reporting';
import {
	DEFAULT_PAGE_SIZE,
	MAX_PAGE_SIZE,
	toCursorPage,
} from '#/lib/pagination';
import { requirePermission } from '#/orpc/workspace';

import { procedure } from '../server';

const isoDateSchema = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date in YYYY-MM-DD format')
	.refine((value) => {
		try {
			resolvedIsoDateRange(value, value);
			return true;
		} catch {
			return false;
		}
	}, 'Enter a valid calendar date');
const expenseCategorySchema = z.enum(expenseCategories);
const expensePaymentMethodSchema = z.enum(expensePaymentMethods);
const scopeSchema = z.string().trim().min(1).max(128).default('active');

const expenseValuesSchema = z.object({
	branchId: z.string().trim().min(1).max(128),
	category: expenseCategorySchema,
	description: z.string().trim().min(2).max(200),
	amount: z.number().min(0.01).max(10_000_000),
	expenseDate: isoDateSchema,
	payee: z.string().trim().max(120).default(''),
	paymentMethod: expensePaymentMethodSchema.default('cash'),
	reference: z.string().trim().max(100).default(''),
	notes: z.string().trim().max(1_000).default(''),
	receiptUrl: z.string().trim().url().max(2_048).or(z.literal('')).default(''),
});

const reportInputSchema = z
	.object({
		from: isoDateSchema,
		to: isoDateSchema,
		scope: scopeSchema,
	})
	.superRefine((value, context) => {
		try {
			resolvedIsoDateRange(value.from, value.to);
		} catch (cause) {
			context.addIssue({
				code: 'custom',
				path: ['to'],
				message:
					cause instanceof Error ? cause.message : 'Invalid reporting period',
			});
		}
	});

function contains(value: string) {
	return `%${value.toLowerCase()}%`;
}

function accessibleScope(
	scope: string,
	activeBranchId: string,
	branches: readonly { id: string }[],
) {
	try {
		return resolvedBranchScopeIds(
			scope,
			activeBranchId,
			branches.map((branch) => branch.id),
		);
	} catch (cause) {
		throw new ORPCError('FORBIDDEN', {
			message:
				cause instanceof Error
					? cause.message
					: 'Selected location is unavailable',
		});
	}
}

function requireAccessibleBranch(
	branchId: string,
	branches: readonly { id: string }[],
) {
	const branch = branches.find((candidate) => candidate.id === branchId);
	if (!branch)
		throw new ORPCError('FORBIDDEN', {
			message: 'You do not have access to this location',
		});
	return branch;
}

function expenseResult({
	expense,
	branchName,
	branchDisabledAt,
	createdByName,
}: {
	expense: typeof expenses.$inferSelect;
	branchName: string;
	branchDisabledAt: Date | null;
	createdByName: string;
}) {
	return {
		...expense,
		branchName,
		branchDisabled: Boolean(branchDisabledAt),
		createdByName,
		classification: expenseClassification(expense.category),
	};
}

async function expenseDetails(id: string, branchIds: string[]) {
	const rows = await db
		.select({
			expense: expenses,
			branchName: restaurants.name,
			branchDisabledAt: restaurants.disabledAt,
			createdByName: users.name,
		})
		.from(expenses)
		.innerJoin(restaurants, eq(restaurants.id, expenses.restaurantId))
		.innerJoin(users, eq(users.id, expenses.createdById))
		.where(and(eq(expenses.id, id), inArray(expenses.restaurantId, branchIds)))
		.limit(1);
	const row = rows[0];
	return row ? expenseResult(row) : null;
}

export const listExpenses = procedure
	.input(
		z
			.object({
				cursor: z.string().min(1).max(260).optional(),
				limit: z
					.number()
					.int()
					.min(1)
					.max(MAX_PAGE_SIZE)
					.default(DEFAULT_PAGE_SIZE),
				search: z.string().trim().max(100).default(''),
				scope: scopeSchema,
				from: isoDateSchema.optional(),
				to: isoDateSchema.optional(),
				category: z
					.union([z.literal('all'), expenseCategorySchema])
					.default('all'),
				paymentMethod: z
					.union([z.literal('all'), expensePaymentMethodSchema])
					.default('all'),
				status: z.enum(['active', 'voided', 'all']).default('active'),
			})
			.superRefine((value, context) => {
				if (Boolean(value.from) !== Boolean(value.to)) {
					context.addIssue({
						code: 'custom',
						path: [value.from ? 'to' : 'from'],
						message: 'Choose both a start and end date',
					});
					return;
				}
				if (value.from && value.to) {
					try {
						resolvedIsoDateRange(value.from, value.to);
					} catch (cause) {
						context.addIssue({
							code: 'custom',
							path: ['to'],
							message:
								cause instanceof Error
									? cause.message
									: 'Invalid expense period',
						});
					}
				}
			}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'expenses');
		const branchIds = accessibleScope(
			input.scope,
			workspace.activeBranch.id,
			workspace.allBranches,
		);
		const baseConditions = [inArray(expenses.restaurantId, branchIds)];
		if (input.search) {
			const pattern = contains(input.search);
			baseConditions.push(
				sql`(lower(${expenses.description}) like ${pattern} or lower(${expenses.payee}) like ${pattern} or lower(${expenses.reference}) like ${pattern} or lower(${expenses.notes}) like ${pattern})`,
			);
		}
		if (input.from) baseConditions.push(gte(expenses.expenseDate, input.from));
		if (input.to) baseConditions.push(lte(expenses.expenseDate, input.to));
		if (input.category !== 'all')
			baseConditions.push(eq(expenses.category, input.category));
		if (input.paymentMethod !== 'all')
			baseConditions.push(eq(expenses.paymentMethod, input.paymentMethod));
		if (input.status === 'active')
			baseConditions.push(isNull(expenses.voidedAt));
		if (input.status === 'voided')
			baseConditions.push(isNotNull(expenses.voidedAt));

		const pageConditions = [...baseConditions];
		if (input.cursor) {
			const separator = input.cursor.indexOf('|');
			const cursorDate = input.cursor.slice(0, separator);
			const cursorId = input.cursor.slice(separator + 1);
			if (separator < 1 || !/^\d{4}-\d{2}-\d{2}$/.test(cursorDate) || !cursorId)
				throw new ORPCError('BAD_REQUEST', {
					message: 'Expense cursor is invalid',
				});
			pageConditions.push(
				or(
					lt(expenses.expenseDate, cursorDate),
					and(eq(expenses.expenseDate, cursorDate), lt(expenses.id, cursorId)),
				) as ReturnType<typeof eq>,
			);
		}

		const [rows, totals] = await Promise.all([
			db
				.select({
					expense: expenses,
					branchName: restaurants.name,
					branchDisabledAt: restaurants.disabledAt,
					createdByName: users.name,
				})
				.from(expenses)
				.innerJoin(restaurants, eq(restaurants.id, expenses.restaurantId))
				.innerJoin(users, eq(users.id, expenses.createdById))
				.where(and(...pageConditions))
				.orderBy(desc(expenses.expenseDate), desc(expenses.id))
				.limit(input.limit + 1),
			db
				.select({
					count: count(),
					activeAmount: sum(
						sql<number>`case when ${expenses.voidedAt} is null then ${expenses.amount} else 0 end`,
					),
				})
				.from(expenses)
				.where(and(...baseConditions)),
		]);
		const page = toCursorPage(
			rows.map(expenseResult),
			input.limit,
			reportNumber(totals[0]?.count),
			(row) => `${row.expenseDate}|${row.id}`,
		);
		return {
			...page,
			activeAmount: reportNumber(totals[0]?.activeAmount),
			scope: {
				requested: input.scope,
				branchIds,
			},
		};
	});

export const getExpense = procedure
	.input(z.object({ id: z.string().trim().min(1).max(128) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'expenses');
		const expense = await expenseDetails(
			input.id,
			workspace.allBranches.map((branch) => branch.id),
		);
		if (!expense)
			throw new ORPCError('NOT_FOUND', { message: 'Expense not found' });
		return expense;
	});

export const createExpense = procedure
	.input(expenseValuesSchema)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'expenses');
		requireAccessibleBranch(input.branchId, workspace.branches);
		const expenseId = ulid();
		const row: typeof expenses.$inferInsert = {
			id: expenseId,
			restaurantId: input.branchId,
			createdById: workspace.user.id,
			category: input.category,
			description: input.description,
			amount: toMinorUnits(input.amount),
			expenseDate: input.expenseDate,
			payee: input.payee,
			paymentMethod: input.paymentMethod,
			reference: input.reference,
			notes: input.notes,
			receiptUrl: input.receiptUrl || null,
		};
		await db.insert(expenses).values(row);
		const created = await expenseDetails(expenseId, [input.branchId]);
		if (!created)
			throw new ORPCError('INTERNAL_SERVER_ERROR', {
				message: 'Expense was saved but could not be loaded',
			});
		return created;
	});

export const updateExpense = procedure
	.input(expenseValuesSchema.extend({ id: z.string().trim().min(1).max(128) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'expenses');
		const accessibleBranchIds = workspace.branches.map((branch) => branch.id);
		requireAccessibleBranch(input.branchId, workspace.branches);
		const existing = await db.query.expenses.findFirst({
			where: and(
				eq(expenses.id, input.id),
				inArray(expenses.restaurantId, accessibleBranchIds),
			),
		});
		if (!existing)
			throw new ORPCError('NOT_FOUND', { message: 'Expense not found' });
		if (existing.voidedAt)
			throw new ORPCError('CONFLICT', {
				message: 'Voided expenses cannot be edited',
			});
		const updated = await db
			.update(expenses)
			.set({
				restaurantId: input.branchId,
				category: input.category,
				description: input.description,
				amount: toMinorUnits(input.amount),
				expenseDate: input.expenseDate,
				payee: input.payee,
				paymentMethod: input.paymentMethod,
				reference: input.reference,
				notes: input.notes,
				receiptUrl: input.receiptUrl || null,
			})
			.where(and(eq(expenses.id, existing.id), isNull(expenses.voidedAt)))
			.returning({ id: expenses.id });
		if (!updated[0])
			throw new ORPCError('CONFLICT', {
				message: 'Expense changed before it could be saved',
			});
		const result = await expenseDetails(existing.id, accessibleBranchIds);
		if (!result)
			throw new ORPCError('INTERNAL_SERVER_ERROR', {
				message: 'Expense was updated but could not be loaded',
			});
		return result;
	});

export const voidExpense = procedure
	.input(z.object({ id: z.string().trim().min(1).max(128) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'expenses');
		const branchIds = workspace.branches.map((branch) => branch.id);
		const existing = await db.query.expenses.findFirst({
			where: and(
				eq(expenses.id, input.id),
				inArray(expenses.restaurantId, branchIds),
			),
		});
		if (!existing)
			throw new ORPCError('NOT_FOUND', { message: 'Expense not found' });
		if (existing.voidedAt)
			throw new ORPCError('CONFLICT', {
				message: 'Expense is already voided',
			});
		const voidedAt = new Date();
		const result = await db
			.update(expenses)
			.set({
				voidedAt,
				voidedById: workspace.user.id,
			})
			.where(and(eq(expenses.id, existing.id), isNull(expenses.voidedAt)))
			.returning({ id: expenses.id });
		if (!result[0])
			throw new ORPCError('CONFLICT', {
				message: 'Expense changed before it could be voided',
			});
		return { id: existing.id, voidedAt };
	});

const financialSelection = {
	orderCount: count(),
	grossSales: sum(orders.subtotal),
	discounts: sum(orders.discountAmount),
	refunds: sum(orders.refundedAmount),
	netCollected: sum(sql<number>`${orders.total} - ${orders.refundedAmount}`),
	netTax: sum(
		sql<number>`case when ${orders.total} <= 0 then 0 else round(1.0 * ${orders.taxAmount} * (${orders.total} - ${orders.refundedAmount}) / ${orders.total}) end`,
	),
	customersServed: sql<number>`count(distinct ${orders.customerId})`,
	refundedOrders: sum(
		sql<number>`case when ${orders.refundedAmount} > 0 then 1 else 0 end`,
	),
};

function settledOrderWhere(branchIds: string[], from: string, to: string) {
	return and(
		inArray(orders.restaurantId, branchIds),
		gte(orders.orderDate, from),
		lte(orders.orderDate, to),
		inArray(orders.paymentStatus, ['paid', 'partially_refunded', 'refunded']),
		ne(orders.status, 'cancelled'),
	);
}

function allOrderWhere(branchIds: string[], from: string, to: string) {
	return and(
		inArray(orders.restaurantId, branchIds),
		gte(orders.orderDate, from),
		lte(orders.orderDate, to),
	);
}

function activeExpenseWhere(branchIds: string[], from: string, to: string) {
	return and(
		inArray(expenses.restaurantId, branchIds),
		gte(expenses.expenseDate, from),
		lte(expenses.expenseDate, to),
		isNull(expenses.voidedAt),
	);
}

export const report = procedure
	.input(reportInputSchema)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'reports');
		const branchIds = accessibleScope(
			input.scope,
			workspace.activeBranch.id,
			workspace.allBranches,
		);
		const selectedBranches = workspace.allBranches.filter((branch) =>
			branchIds.includes(branch.id),
		);
		const range = resolvedIsoDateRange(input.from, input.to);
		const currentWhere = settledOrderWhere(branchIds, range.from, range.to);
		const previousWhere = settledOrderWhere(
			branchIds,
			range.previousFrom,
			range.previousTo,
		);

		const [
			currentSummaryRows,
			previousSummaryRows,
			currentCostRows,
			previousCostRows,
			currentReturnedCostRows,
			previousReturnedCostRows,
			currentExpenseRows,
			previousExpenseRows,
			currentCancelledRows,
			previousCancelledRows,
			dailySalesRows,
			dailyCostRows,
			dailyReturnedCostRows,
			dailyExpenseRows,
			branchSalesRows,
			branchCostRows,
			branchReturnedCostRows,
			branchExpenseRows,
			branchCancelledRows,
			cashierRows,
			paymentRows,
			itemRows,
			itemRefundRows,
			discountRows,
			orderTypeRows,
			sourceRows,
			orderStatusRows,
			paymentStatusRows,
			kitchenStatusRows,
			expenseCategoryRows,
			expensePaymentRows,
			inventoryBranchRows,
			lowStockRows,
			customerFrequencyRows,
			anonymousCustomerRows,
		] = await Promise.all([
			db.select(financialSelection).from(orders).where(currentWhere),
			db.select(financialSelection).from(orders).where(previousWhere),
			db
				.select({
					value: sum(
						sql<number>`${orderLines.unitCost} * ${orderLines.quantity}`,
					),
				})
				.from(orderLines)
				.innerJoin(orders, eq(orders.id, orderLines.orderId))
				.where(currentWhere),
			db
				.select({
					value: sum(
						sql<number>`${orderLines.unitCost} * ${orderLines.quantity}`,
					),
				})
				.from(orderLines)
				.innerJoin(orders, eq(orders.id, orderLines.orderId))
				.where(previousWhere),
			db
				.select({
					value: sum(
						sql<number>`${orderLines.unitCost} * ${orderLineRefunds.quantity}`,
					),
				})
				.from(orderLineRefunds)
				.innerJoin(orderLines, eq(orderLines.id, orderLineRefunds.orderLineId))
				.innerJoin(orders, eq(orders.id, orderLineRefunds.orderId))
				.where(currentWhere),
			db
				.select({
					value: sum(
						sql<number>`${orderLines.unitCost} * ${orderLineRefunds.quantity}`,
					),
				})
				.from(orderLineRefunds)
				.innerJoin(orderLines, eq(orderLines.id, orderLineRefunds.orderLineId))
				.innerJoin(orders, eq(orders.id, orderLineRefunds.orderId))
				.where(previousWhere),
			db
				.select({
					category: expenses.category,
					amount: sum(expenses.amount),
					count: count(),
				})
				.from(expenses)
				.where(activeExpenseWhere(branchIds, range.from, range.to))
				.groupBy(expenses.category),
			db
				.select({
					category: expenses.category,
					amount: sum(expenses.amount),
					count: count(),
				})
				.from(expenses)
				.where(
					activeExpenseWhere(branchIds, range.previousFrom, range.previousTo),
				)
				.groupBy(expenses.category),
			db
				.select({ value: count() })
				.from(orders)
				.where(
					and(
						allOrderWhere(branchIds, range.from, range.to),
						eq(orders.status, 'cancelled'),
					),
				),
			db
				.select({ value: count() })
				.from(orders)
				.where(
					and(
						allOrderWhere(branchIds, range.previousFrom, range.previousTo),
						eq(orders.status, 'cancelled'),
					),
				),
			db
				.select({
					date: orders.orderDate,
					orders: count(),
					grossSales: sum(orders.subtotal),
					discounts: sum(orders.discountAmount),
					refunds: sum(orders.refundedAmount),
					netCollected: sum(
						sql<number>`${orders.total} - ${orders.refundedAmount}`,
					),
					netTax: sum(
						sql<number>`case when ${orders.total} <= 0 then 0 else round(1.0 * ${orders.taxAmount} * (${orders.total} - ${orders.refundedAmount}) / ${orders.total}) end`,
					),
				})
				.from(orders)
				.where(currentWhere)
				.groupBy(orders.orderDate),
			db
				.select({
					date: orders.orderDate,
					costOfGoodsSold: sum(
						sql<number>`${orderLines.unitCost} * ${orderLines.quantity}`,
					),
				})
				.from(orderLines)
				.innerJoin(orders, eq(orders.id, orderLines.orderId))
				.where(currentWhere)
				.groupBy(orders.orderDate),
			db
				.select({
					date: orders.orderDate,
					costOfGoodsSold: sum(
						sql<number>`${orderLines.unitCost} * ${orderLineRefunds.quantity}`,
					),
				})
				.from(orderLineRefunds)
				.innerJoin(orderLines, eq(orderLines.id, orderLineRefunds.orderLineId))
				.innerJoin(orders, eq(orders.id, orderLineRefunds.orderId))
				.where(currentWhere)
				.groupBy(orders.orderDate),
			db
				.select({
					date: expenses.expenseDate,
					category: expenses.category,
					amount: sum(expenses.amount),
				})
				.from(expenses)
				.where(activeExpenseWhere(branchIds, range.from, range.to))
				.groupBy(expenses.expenseDate, expenses.category),
			db
				.select({
					branchId: orders.restaurantId,
					branchName: restaurants.name,
					...financialSelection,
				})
				.from(orders)
				.innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
				.where(currentWhere)
				.groupBy(orders.restaurantId, restaurants.name),
			db
				.select({
					branchId: orders.restaurantId,
					costOfGoodsSold: sum(
						sql<number>`${orderLines.unitCost} * ${orderLines.quantity}`,
					),
				})
				.from(orderLines)
				.innerJoin(orders, eq(orders.id, orderLines.orderId))
				.where(currentWhere)
				.groupBy(orders.restaurantId),
			db
				.select({
					branchId: orders.restaurantId,
					costOfGoodsSold: sum(
						sql<number>`${orderLines.unitCost} * ${orderLineRefunds.quantity}`,
					),
				})
				.from(orderLineRefunds)
				.innerJoin(orderLines, eq(orderLines.id, orderLineRefunds.orderLineId))
				.innerJoin(orders, eq(orders.id, orderLineRefunds.orderId))
				.where(currentWhere)
				.groupBy(orders.restaurantId),
			db
				.select({
					branchId: expenses.restaurantId,
					category: expenses.category,
					amount: sum(expenses.amount),
				})
				.from(expenses)
				.where(activeExpenseWhere(branchIds, range.from, range.to))
				.groupBy(expenses.restaurantId, expenses.category),
			db
				.select({
					branchId: orders.restaurantId,
					value: count(),
				})
				.from(orders)
				.where(
					and(
						allOrderWhere(branchIds, range.from, range.to),
						eq(orders.status, 'cancelled'),
					),
				)
				.groupBy(orders.restaurantId),
			db
				.select({
					cashierId: orders.cashierId,
					cashierName: sql<string>`coalesce(${users.name}, 'Online / no cashier')`,
					orders: count(),
					grossSales: sum(orders.subtotal),
					refunds: sum(orders.refundedAmount),
					netCollected: sum(
						sql<number>`${orders.total} - ${orders.refundedAmount}`,
					),
				})
				.from(orders)
				.leftJoin(users, eq(users.id, orders.cashierId))
				.where(currentWhere)
				.groupBy(orders.cashierId, users.name)
				.orderBy(
					desc(sum(sql<number>`${orders.total} - ${orders.refundedAmount}`)),
				),
			db
				.select({
					method: orderPayments.method,
					incoming: sum(
						sql<number>`case when ${orderPayments.kind} = 'payment' then ${orderPayments.amount} else 0 end`,
					),
					refunded: sum(
						sql<number>`case when ${orderPayments.kind} = 'refund' then ${orderPayments.amount} else 0 end`,
					),
					net: sum(
						sql<number>`case when ${orderPayments.kind} = 'refund' then -${orderPayments.amount} else ${orderPayments.amount} end`,
					),
					allocations: count(),
				})
				.from(orderPayments)
				.innerJoin(orders, eq(orders.id, orderPayments.orderId))
				.where(currentWhere)
				.groupBy(orderPayments.method),
			db
				.select({
					itemId: orderLines.itemId,
					name: orderLines.itemName,
					quantity: sum(orderLines.quantity),
					grossSales: sum(orderLines.lineTotal),
					discounts: sum(
						sql<number>`case when ${orders.subtotal} <= 0 then 0 else round(1.0 * ${orders.discountAmount} * ${orderLines.lineTotal} / ${orders.subtotal}) end`,
					),
					costOfGoodsSold: sum(
						sql<number>`${orderLines.unitCost} * ${orderLines.quantity}`,
					),
					orderCount: sql<number>`count(distinct ${orderLines.orderId})`,
				})
				.from(orderLines)
				.innerJoin(orders, eq(orders.id, orderLines.orderId))
				.where(currentWhere)
				.groupBy(orderLines.itemId, orderLines.itemName)
				.orderBy(desc(sum(orderLines.quantity)))
				.limit(20),
			db
				.select({
					itemId: orderLines.itemId,
					name: orderLines.itemName,
					quantity: sum(orderLineRefunds.quantity),
					amount: sum(orderLineRefunds.amount),
					returnedCostOfGoodsSold: sum(
						sql<number>`${orderLines.unitCost} * ${orderLineRefunds.quantity}`,
					),
				})
				.from(orderLineRefunds)
				.innerJoin(orderLines, eq(orderLines.id, orderLineRefunds.orderLineId))
				.innerJoin(orders, eq(orders.id, orderLineRefunds.orderId))
				.where(currentWhere)
				.groupBy(orderLines.itemId, orderLines.itemName),
			db
				.select({
					code: orders.discountCode,
					name: discounts.name,
					uses: count(),
					discountAmount: sum(orders.discountAmount),
					grossSales: sum(orders.subtotal),
					netCollected: sum(
						sql<number>`${orders.total} - ${orders.refundedAmount}`,
					),
				})
				.from(orders)
				.leftJoin(discounts, eq(discounts.id, orders.discountId))
				.where(and(currentWhere, isNotNull(orders.discountCode)))
				.groupBy(orders.discountCode, discounts.name)
				.orderBy(desc(sum(orders.discountAmount))),
			db
				.select({
					type: orders.type,
					orders: count(),
					grossSales: sum(orders.subtotal),
					netCollected: sum(
						sql<number>`${orders.total} - ${orders.refundedAmount}`,
					),
				})
				.from(orders)
				.where(currentWhere)
				.groupBy(orders.type),
			db
				.select({
					source: orders.source,
					orders: count(),
					netCollected: sum(
						sql<number>`${orders.total} - ${orders.refundedAmount}`,
					),
				})
				.from(orders)
				.where(currentWhere)
				.groupBy(orders.source),
			db
				.select({ value: orders.status, count: count() })
				.from(orders)
				.where(allOrderWhere(branchIds, range.from, range.to))
				.groupBy(orders.status),
			db
				.select({ value: orders.paymentStatus, count: count() })
				.from(orders)
				.where(allOrderWhere(branchIds, range.from, range.to))
				.groupBy(orders.paymentStatus),
			db
				.select({ value: orders.kitchenStatus, count: count() })
				.from(orders)
				.where(allOrderWhere(branchIds, range.from, range.to))
				.groupBy(orders.kitchenStatus),
			db
				.select({
					category: expenses.category,
					amount: sum(expenses.amount),
					count: count(),
				})
				.from(expenses)
				.where(activeExpenseWhere(branchIds, range.from, range.to))
				.groupBy(expenses.category)
				.orderBy(desc(sum(expenses.amount))),
			db
				.select({
					method: expenses.paymentMethod,
					amount: sum(expenses.amount),
					count: count(),
				})
				.from(expenses)
				.where(activeExpenseWhere(branchIds, range.from, range.to))
				.groupBy(expenses.paymentMethod)
				.orderBy(desc(sum(expenses.amount))),
			db
				.select({
					branchId: itemBranches.restaurantId,
					branchName: restaurants.name,
					assignments: count(),
					trackedItems: sum(
						sql<number>`case when ${itemBranches.trackInventory} then 1 else 0 end`,
					),
					lowStockItems: sum(
						sql<number>`case when ${itemBranches.trackInventory} and ${itemBranches.stock} <= 5 then 1 else 0 end`,
					),
					outOfStockItems: sum(
						sql<number>`case when ${itemBranches.trackInventory} and ${itemBranches.stock} <= 0 then 1 else 0 end`,
					),
					unitsOnHand: sum(
						sql<number>`case when ${itemBranches.trackInventory} then ${itemBranches.stock} else 0 end`,
					),
					inventoryValueAtBaseCost: sum(
						sql<number>`case when ${itemBranches.trackInventory} then ${itemBranches.stock} * ${items.costPrice} else 0 end`,
					),
					onlineItems: sum(
						sql<number>`case when ${items.onlineOrderingEnabled} and ${items.isVisible} and ${items.isAvailable} and not ${items.isOutOfStock} and ${itemBranches.isAvailable} then 1 else 0 end`,
					),
				})
				.from(itemBranches)
				.innerJoin(items, eq(items.id, itemBranches.itemId))
				.innerJoin(restaurants, eq(restaurants.id, itemBranches.restaurantId))
				.where(inArray(itemBranches.restaurantId, branchIds))
				.groupBy(itemBranches.restaurantId, restaurants.name),
			db
				.select({
					branchId: itemBranches.restaurantId,
					branchName: restaurants.name,
					itemId: items.id,
					itemName: items.name,
					stock: itemBranches.stock,
					costPrice: items.costPrice,
				})
				.from(itemBranches)
				.innerJoin(items, eq(items.id, itemBranches.itemId))
				.innerJoin(restaurants, eq(restaurants.id, itemBranches.restaurantId))
				.where(
					and(
						inArray(itemBranches.restaurantId, branchIds),
						eq(itemBranches.trackInventory, true),
						lte(itemBranches.stock, 5),
					),
				)
				.orderBy(itemBranches.stock)
				.limit(20),
			db
				.select({
					customerId: orders.customerId,
					orders: count(),
					netCollected: sum(
						sql<number>`${orders.total} - ${orders.refundedAmount}`,
					),
				})
				.from(orders)
				.where(and(currentWhere, isNotNull(orders.customerId)))
				.groupBy(orders.customerId),
			db
				.select({ value: count() })
				.from(orders)
				.where(and(currentWhere, isNull(orders.customerId))),
		]);

		const currentExpenses = expenseTotals(currentExpenseRows);
		const previousExpenses = expenseTotals(previousExpenseRows);
		const summary = financialSummary({
			row: currentSummaryRows[0],
			costOfGoodsSold: currentCostRows[0]?.value,
			returnedCostOfGoodsSold: currentReturnedCostRows[0]?.value,
			expenses: currentExpenses,
			cancelledOrders: currentCancelledRows[0]?.value,
		});
		const previous = financialSummary({
			row: previousSummaryRows[0],
			costOfGoodsSold: previousCostRows[0]?.value,
			returnedCostOfGoodsSold: previousReturnedCostRows[0]?.value,
			expenses: previousExpenses,
			cancelledOrders: previousCancelledRows[0]?.value,
		});
		const daily = buildDailyReport({
			dates: range.dates,
			sales: dailySalesRows,
			costs: dailyCostRows,
			returnedCosts: dailyReturnedCostRows,
			expenses: dailyExpenseRows,
		});

		const branchCosts = new Map(
			branchCostRows.map((row) => [row.branchId, row.costOfGoodsSold]),
		);
		const branchReturnedCosts = new Map(
			branchReturnedCostRows.map((row) => [row.branchId, row.costOfGoodsSold]),
		);
		const branchExpenses = new Map<
			string,
			Array<(typeof branchExpenseRows)[number]>
		>();
		for (const row of branchExpenseRows) {
			const current = branchExpenses.get(row.branchId) ?? [];
			current.push(row);
			branchExpenses.set(row.branchId, current);
		}
		const branchSales = new Map(
			branchSalesRows.map((row) => [row.branchId, row]),
		);
		const branchCancellations = new Map(
			branchCancelledRows.map((row) => [row.branchId, reportNumber(row.value)]),
		);
		const branchPerformance = selectedBranches
			.map((branch) => ({
				id: branch.id,
				name: branch.name,
				isPrimary: branch.isPrimary,
				timeZone: branch.timeZone,
				...financialSummary({
					row: branchSales.get(branch.id),
					costOfGoodsSold: branchCosts.get(branch.id),
					returnedCostOfGoodsSold: branchReturnedCosts.get(branch.id),
					expenses: expenseTotals(branchExpenses.get(branch.id) ?? []),
					cancelledOrders: branchCancellations.get(branch.id),
				}),
			}))
			.sort((left, right) => right.netCollected - left.netCollected);

		const itemRefunds = new Map(
			itemRefundRows.map((row) => [
				reportItemKey(row.itemId, row.name),
				{
					quantity: reportNumber(row.quantity),
					amount: reportNumber(row.amount),
					returnedCostOfGoodsSold: reportNumber(row.returnedCostOfGoodsSold),
				},
			]),
		);
		const inventoryBranches = inventoryBranchRows.map((row) => ({
			branchId: row.branchId,
			branchName: row.branchName,
			assignments: reportNumber(row.assignments),
			trackedItems: reportNumber(row.trackedItems),
			lowStockItems: reportNumber(row.lowStockItems),
			outOfStockItems: reportNumber(row.outOfStockItems),
			unitsOnHand: reportNumber(row.unitsOnHand),
			inventoryValueAtBaseCost: reportNumber(row.inventoryValueAtBaseCost),
			onlineItems: reportNumber(row.onlineItems),
		}));
		const inventorySummary = inventoryBranches.reduce(
			(total, branch) => ({
				assignments: total.assignments + branch.assignments,
				trackedItems: total.trackedItems + branch.trackedItems,
				lowStockItems: total.lowStockItems + branch.lowStockItems,
				outOfStockItems: total.outOfStockItems + branch.outOfStockItems,
				unitsOnHand: total.unitsOnHand + branch.unitsOnHand,
				inventoryValueAtBaseCost:
					total.inventoryValueAtBaseCost + branch.inventoryValueAtBaseCost,
				onlineItems: total.onlineItems + branch.onlineItems,
			}),
			{
				assignments: 0,
				trackedItems: 0,
				lowStockItems: 0,
				outOfStockItems: 0,
				unitsOnHand: 0,
				inventoryValueAtBaseCost: 0,
				onlineItems: 0,
			},
		);
		const paymentNet = paymentRows.reduce(
			(total, row) => total + reportNumber(row.net),
			0,
		);

		return {
			business: {
				id: workspace.business.id,
				name: workspace.business.name,
				currency: workspace.business.currency,
			},
			scope: {
				requested: input.scope,
				branchIds,
				branches: selectedBranches.map((branch) => ({
					id: branch.id,
					name: branch.name,
					isPrimary: branch.isPrimary,
					timeZone: branch.timeZone,
				})),
			},
			range,
			summary,
			previous,
			daily,
			branchPerformance,
			cashiers: cashierRows.map((row) => {
				const orderCount = reportNumber(row.orders);
				const netCollected = reportNumber(row.netCollected);
				return {
					cashierId: row.cashierId,
					cashierName: row.cashierName,
					orders: orderCount,
					grossSales: reportNumber(row.grossSales),
					refunds: reportNumber(row.refunds),
					netCollected,
					averageOrderValue: orderCount
						? Math.round(netCollected / orderCount)
						: 0,
				};
			}),
			payments: paymentRows.map((row) => ({
				method: row.method,
				incoming: reportNumber(row.incoming),
				refunded: reportNumber(row.refunded),
				net: reportNumber(row.net),
				allocations: reportNumber(row.allocations),
			})),
			paymentReconciliation: {
				netPayments: paymentNet,
				netCollected: summary.netCollected,
				difference: paymentNet - summary.netCollected,
			},
			items: itemRows.map((row) => {
				const refunded = itemRefunds.get(
					reportItemKey(row.itemId, row.name),
				) ?? {
					quantity: 0,
					amount: 0,
					returnedCostOfGoodsSold: 0,
				};
				const quantity = reportNumber(row.quantity);
				const grossSales = reportNumber(row.grossSales);
				const discounts = reportNumber(row.discounts);
				const netSales = grossSales - discounts - refunded.amount;
				const costOfGoodsSold = costOfGoodsSoldSummary(
					row.costOfGoodsSold,
					refunded.returnedCostOfGoodsSold,
				);
				return {
					itemId: row.itemId,
					name: row.name,
					quantity,
					refundedQuantity: refunded.quantity,
					netQuantity: Math.max(0, quantity - refunded.quantity),
					grossSales,
					discounts,
					refundedAmount: refunded.amount,
					netSales,
					grossCostOfGoodsSold: costOfGoodsSold.gross,
					returnedCostOfGoodsSold: costOfGoodsSold.returned,
					costOfGoodsSold: costOfGoodsSold.net,
					orderCount: reportNumber(row.orderCount),
				};
			}),
			discounts: discountRows.map((row) => ({
				code: row.code,
				name: row.name ?? row.code ?? 'Deleted discount',
				uses: reportNumber(row.uses),
				discountAmount: reportNumber(row.discountAmount),
				grossSales: reportNumber(row.grossSales),
				netCollected: reportNumber(row.netCollected),
			})),
			orderTypes: orderTypeRows.map((row) => ({
				type: row.type,
				orders: reportNumber(row.orders),
				grossSales: reportNumber(row.grossSales),
				netCollected: reportNumber(row.netCollected),
			})),
			sources: sourceRows.map((row) => ({
				source: row.source,
				orders: reportNumber(row.orders),
				netCollected: reportNumber(row.netCollected),
			})),
			statuses: {
				orders: mergeCountRows(orderStatusRows),
				payments: mergeCountRows(paymentStatusRows),
				kitchen: mergeCountRows(kitchenStatusRows),
			},
			expenses: {
				totals: currentExpenses,
				categories: expenseCategoryRows.map((row) => ({
					category: row.category,
					amount: reportNumber(row.amount),
					count: reportNumber(row.count),
				})),
				paymentMethods: expensePaymentRows.map((row) => ({
					method: row.method,
					amount: reportNumber(row.amount),
					count: reportNumber(row.count),
				})),
			},
			inventory: {
				summary: inventorySummary,
				branches: inventoryBranches,
				lowStock: lowStockRows.map((row) => ({
					...row,
					inventoryValueAtBaseCost: row.stock * row.costPrice,
				})),
			},
			customers: {
				knownCustomers: customerFrequencyRows.length,
				repeatCustomers: customerFrequencyRows.filter(
					(row) => reportNumber(row.orders) > 1,
				).length,
				knownCustomerOrders: customerFrequencyRows.reduce(
					(total, row) => total + reportNumber(row.orders),
					0,
				),
				anonymousOrders: reportNumber(anonymousCustomerRows[0]?.value),
				knownCustomerRevenue: customerFrequencyRows.reduce(
					(total, row) => total + reportNumber(row.netCollected),
					0,
				),
			},
			accountingBasis: {
				sales: 'order_date' as const,
				expenses: 'expense_date' as const,
				costOfGoodsSold:
					'incurred_order_line_cost_net_of_item_returns' as const,
			},
			generatedAt: new Date(),
		};
	});

export const financeRouter = {
	listExpenses,
	getExpense,
	createExpense,
	updateExpense,
	voidExpense,
	report,
};
