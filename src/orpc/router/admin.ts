import { ORPCError } from '@orpc/server';
import slugify from '@sindresorhus/slugify';
import {
	and,
	asc,
	count,
	desc,
	eq,
	exists,
	gte,
	inArray,
	isNotNull,
	isNull,
	lt,
	lte,
	ne,
	notInArray,
	or,
	sql,
	sum,
} from 'drizzle-orm';
import { ulid } from 'ulidx';
import { z } from 'zod';
import { auth } from '#/auth/auth';
import { db } from '#/db';
import { sessions, users } from '#/db/auth-schema';
import {
	categories,
	customerBalanceTransactions,
	customers,
	discountBranches,
	discounts,
	itemBranches,
	itemCategories,
	items,
	orderLines,
	orderPayments,
	orders,
	posRegisterSessions,
	restaurantPaymentAccounts,
	restaurantPaymentMethods,
	restaurantMemberBranches,
	restaurantMembers,
	restaurants,
	variantGroups,
	variants,
} from '#/db/schema';
import {
	apiPermissions,
	inventoryValues,
	resolvedIsoDateRange,
	resolvedStaffBranchIds,
	staffRoles,
	storedDiscountValue,
	toMinorUnits,
} from '#/lib/business-rules';
import {
	categoryEnglishNameExists,
	itemEnglishNameExists,
} from '#/lib/catalog-names.server';
import { writeAuditLogBestEffort } from '#/lib/audit-log.server';
import { deleteBranchAndOperationalData } from '#/lib/branch-lifecycle.server';
import { localizedTextInput } from '#/lib/localized-text';
import {
	customerHasOrders,
	deleteCustomerRecord,
} from '#/lib/customer-management.server';
import {
	assertUniqueCustomerIdentity,
	customerIdentityValues,
	throwCustomerIdentityConstraint,
} from '#/lib/customer-identity.server';
import {
	openingHoursSchema,
	timeFormatSchema,
	timeZoneSchema,
} from '#/lib/opening-hours';
import {
	builtInPaymentProviderIds,
	paymentGatewayRegistry,
} from '#/lib/payment-gateways';
import { effectivePaymentMethods } from '#/lib/payment-settings.server';
import {
	DEFAULT_PAGE_SIZE,
	MAX_PAGE_SIZE,
	toCursorPage,
} from '#/lib/pagination';
import { generatePosPin } from '#/lib/pos-pin';
import { storefrontStyleSchema } from '#/lib/storefront-style';
import { storefrontColorSchema } from '#/lib/storefront-theme';
import {
	requirePermission,
	requireUser,
	requireWorkspace,
} from '#/orpc/workspace';
import { procedure } from '../server';

const apiAccessSchema = z.enum(['none', 'read', 'read_write']);
const cursorListInput = z.object({
	cursor: z.string().min(1).optional(),
	limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
	search: z.string().trim().max(100).default(''),
});
const catalogListSort = z.enum(['updated_desc', 'name_asc']);

function cursorOffset(cursor: string | undefined) {
	const offset = Number(cursor ?? 0);
	return Number.isSafeInteger(offset) && offset >= 0 ? offset : 0;
}
const posPinSchema = z
	.string()
	.regex(/^\d{4,8}$/, 'PIN must contain between 4 and 8 digits');

const discountInput = z.object({
	name: z.string().trim().min(1).max(80),
	code: z
		.string()
		.trim()
		.min(2)
		.max(30)
		.transform((value) => value.toUpperCase()),
	type: z.enum(['percentage', 'fixed']),
	value: z.number().positive(),
	allBranches: z.boolean().default(true),
	branchIds: z.array(z.string().min(1)).max(100).default([]),
});

function contains(value: string) {
	return `%${value.toLowerCase()}%`;
}

function assertBusinessWideSettingsAccess(workspace: {
	membership?: { allBranches: boolean } | null;
}) {
	if (workspace.membership && !workspace.membership.allBranches)
		throw new ORPCError('FORBIDDEN', {
			message:
				'This setting affects every location and requires access to all locations',
		});
}

function catalogItemAccessCondition(businessId: string) {
	return eq(items.restaurantId, businessId);
}

function catalogCategoryAccessCondition(businessId: string) {
	return eq(categories.restaurantId, businessId);
}

async function accessibleCatalogItem(itemId: string, businessId: string) {
	return db.query.items.findFirst({
		where: and(eq(items.id, itemId), catalogItemAccessCondition(businessId)),
	});
}

async function allBusinessBranches(businessId: string) {
	return db
		.select()
		.from(restaurants)
		.where(
			and(
				isNull(restaurants.disabledAt),
				or(
					eq(restaurants.id, businessId),
					eq(restaurants.parentRestaurantId, businessId),
				),
			),
		)
		.orderBy(asc(restaurants.name));
}

async function revokePosActorSessions(userId: string) {
	await db
		.update(sessions)
		.set({ posActorUserId: null })
		.where(eq(sessions.posActorUserId, userId));
}

async function resolveDiscountScope(
	workspace: Awaited<ReturnType<typeof requireWorkspace>>,
	allBranches: boolean,
	branchIds: string[],
) {
	const accessibleIds = workspace.branches.map((branch) => branch.id);
	const selectedIds = [...new Set(branchIds)];
	if (selectedIds.some((id) => !accessibleIds.includes(id)))
		throw new ORPCError('FORBIDDEN', {
			message: 'One or more selected locations are unavailable',
		});
	if (!allBranches && selectedIds.length === 0)
		throw new ORPCError('BAD_REQUEST', {
			message: 'Select at least one location',
		});
	if (allBranches) {
		const allBusinessBranches = await db
			.select({ id: restaurants.id })
			.from(restaurants)
			.where(
				and(
					isNull(restaurants.disabledAt),
					or(
						eq(restaurants.id, workspace.business.id),
						eq(restaurants.parentRestaurantId, workspace.business.id),
					),
				),
			);
		if (
			allBusinessBranches.some((branch) => !accessibleIds.includes(branch.id))
		)
			throw new ORPCError('FORBIDDEN', {
				message:
					'Only staff with access to every location can create an all-location discount',
			});
	}
	return allBranches ? [] : selectedIds;
}

async function discountScopeDetails(
	discount: Pick<typeof discounts.$inferSelect, 'id' | 'allBranches'>,
	workspace: Awaited<ReturnType<typeof requireWorkspace>>,
) {
	const assignments = await db
		.select({ restaurantId: discountBranches.restaurantId })
		.from(discountBranches)
		.where(eq(discountBranches.discountId, discount.id));
	const accessibleIds = new Set(workspace.branches.map((branch) => branch.id));
	const branchIds = assignments.map((row) => row.restaurantId);
	const allBusinessBranches = discount.allBranches
		? await db
				.select({ id: restaurants.id })
				.from(restaurants)
				.where(
					and(
						isNull(restaurants.disabledAt),
						or(
							eq(restaurants.id, workspace.business.id),
							eq(restaurants.parentRestaurantId, workspace.business.id),
						),
					),
				)
		: [];
	return {
		branchIds,
		visibleBranchIds: branchIds.filter((id) => accessibleIds.has(id)),
		canAccess:
			discount.allBranches || branchIds.some((id) => accessibleIds.has(id)),
		canManage: discount.allBranches
			? allBusinessBranches.every((branch) => accessibleIds.has(branch.id))
			: branchIds.every((id) => accessibleIds.has(id)),
	};
}

async function uniqueSlug(
	name: string,
	exists: (slug: string) => Promise<boolean>,
) {
	const base = slugify(name) || 'untitled';
	let candidate = base;
	let suffix = 2;
	while (await exists(candidate)) candidate = `${base}-${suffix++}`;
	return candidate;
}

function nextEntityCode(
	prefix: string,
	codes: Array<string | null | undefined>,
) {
	const highest = codes.reduce((maximum, code) => {
		const match = code?.match(new RegExp(`^${prefix}(\\d+)$`));
		return match ? Math.max(maximum, Number(match[1])) : maximum;
	}, 1000);
	return `${prefix}${highest + 1}`;
}

async function dashboardData(headers: Headers) {
	const { business, primaryBranch, activeBranch, role, permissions } =
		await requireWorkspace(headers);
	const branches = await allBusinessBranches(business.id);
	// Keep D1 reads sequential. These collections back the catalog editor and
	// are business-owned; branch assignments only control sale availability and
	// stock, not whether an admin can see the underlying records.
	const categoryRows = await db
		.select()
		.from(categories)
		.where(eq(categories.restaurantId, business.id))
		.orderBy(asc(categories.sortOrder), asc(categories.name));
	const itemRows = await db
		.select()
		.from(items)
		.where(eq(items.restaurantId, business.id))
		.orderBy(asc(items.sortOrder), asc(items.name));
	const categoryAssignmentRows = itemRows.length
		? await db
				.select()
				.from(itemCategories)
				.where(
					inArray(
						itemCategories.itemId,
						itemRows.map((item) => item.id),
					),
				)
		: [];
	const groupRows = await db
		.select()
		.from(variantGroups)
		.where(eq(variantGroups.restaurantId, business.id))
		.orderBy(asc(variantGroups.sortOrder), asc(variantGroups.name));
	const variantRows = await db
		.select()
		.from(variants)
		.where(eq(variants.restaurantId, business.id))
		.orderBy(asc(variants.name));
	const discountRows = await db
		.select()
		.from(discounts)
		.where(eq(discounts.restaurantId, business.id))
		.orderBy(asc(discounts.name));
	const customerRows = await db
		.select()
		.from(customers)
		.where(eq(customers.restaurantId, business.id))
		.orderBy(asc(customers.name));
	return {
		restaurant: business,
		role,
		permissions,
		branches,
		primaryBranch,
		activeBranch,
		categories: categoryRows,
		items: itemRows,
		categoryAssignments: categoryAssignmentRows,
		variantGroups: groupRows,
		variants: variantRows,
		discounts: discountRows,
		customers: customerRows,
	};
}

const overviewInput = z.object({
	from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	branchId: z.string().min(1).optional(),
});

function numberValue(value: unknown) {
	return Number(value ?? 0);
}

export const overview = procedure
	.input(overviewInput)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'overview');
		const range = resolvedIsoDateRange(input.from, input.to);
		const selectedBranches = input.branchId
			? workspace.branches.filter((branch) => branch.id === input.branchId)
			: [workspace.activeBranch];
		if (!selectedBranches.length) throw new Error('Branch not found');
		const branchIds = selectedBranches.map((branch) => branch.id);
		const paidOrderWhere = (from: string, to: string) =>
			and(
				inArray(orders.restaurantId, branchIds),
				gte(orders.orderDate, from),
				lte(orders.orderDate, to),
				inArray(orders.paymentStatus, ['paid', 'partially_refunded']),
				ne(orders.status, 'cancelled'),
			);
		const summarySelection = {
			orderCount: count(),
			grossSales: sum(
				sql<number>`case when ${orders.total} = 0 then 0 else round(${orders.subtotal} * (${orders.total} - ${orders.refundedAmount}) / ${orders.total}) end`,
			),
			discounts: sum(
				sql<number>`case when ${orders.total} = 0 then 0 else round(${orders.discountAmount} * (${orders.total} - ${orders.refundedAmount}) / ${orders.total}) end`,
			),
			taxes: sum(
				sql<number>`case when ${orders.total} = 0 then 0 else round(${orders.taxAmount} * (${orders.total} - ${orders.refundedAmount}) / ${orders.total}) end`,
			),
			netSales: sum(sql<number>`${orders.total} - ${orders.refundedAmount}`),
			customersServed: sql<number>`count(distinct ${orders.customerId})`,
		};
		const [
			currentRows,
			previousRows,
			currentCostRows,
			previousCostRows,
			trendRows,
			paymentRows,
			orderTypeRows,
			topItemRows,
			outstandingRows,
			activeDiscountRows,
			lowStockRows,
		] = await Promise.all([
			db
				.select(summarySelection)
				.from(orders)
				.where(paidOrderWhere(range.from, range.to)),
			db
				.select(summarySelection)
				.from(orders)
				.where(paidOrderWhere(range.previousFrom, range.previousTo)),
			db
				.select({
					value: sum(
						sql<number>`${orderLines.unitCost} * ${orderLines.quantity}`,
					),
				})
				.from(orderLines)
				.innerJoin(orders, eq(orders.id, orderLines.orderId))
				.where(paidOrderWhere(range.from, range.to)),
			db
				.select({
					value: sum(
						sql<number>`${orderLines.unitCost} * ${orderLines.quantity}`,
					),
				})
				.from(orderLines)
				.innerJoin(orders, eq(orders.id, orderLines.orderId))
				.where(paidOrderWhere(range.previousFrom, range.previousTo)),
			db
				.select({
					date: orders.orderDate,
					sales: sum(sql<number>`${orders.total} - ${orders.refundedAmount}`),
					orders: count(),
				})
				.from(orders)
				.where(paidOrderWhere(range.from, range.to))
				.groupBy(orders.orderDate)
				.orderBy(asc(orders.orderDate)),
			db
				.select({
					method: orderPayments.method,
					amount: sql<number>`sum(case when ${orderPayments.kind} = 'refund' then -${orderPayments.amount} else ${orderPayments.amount} end)`,
					count: count(),
				})
				.from(orderPayments)
				.innerJoin(orders, eq(orders.id, orderPayments.orderId))
				.where(paidOrderWhere(range.from, range.to))
				.groupBy(orderPayments.method)
				.orderBy(desc(sql`sum(${orderPayments.amount})`)),
			db
				.select({
					type: orders.type,
					orders: count(),
					sales: sum(orders.total),
				})
				.from(orders)
				.where(paidOrderWhere(range.from, range.to))
				.groupBy(orders.type)
				.orderBy(desc(count())),
			db
				.select({
					itemId: orderLines.itemId,
					name: orderLines.itemName,
					quantity: sum(orderLines.quantity),
					sales: sum(orderLines.lineTotal),
				})
				.from(orderLines)
				.innerJoin(orders, eq(orders.id, orderLines.orderId))
				.where(paidOrderWhere(range.from, range.to))
				.groupBy(orderLines.itemId, orderLines.itemName)
				.orderBy(desc(sum(orderLines.quantity)))
				.limit(6),
			db
				.select({
					orders: count(),
					value: sum(orders.total),
				})
				.from(orders)
				.where(
					and(
						inArray(orders.restaurantId, branchIds),
						gte(orders.orderDate, range.from),
						lte(orders.orderDate, range.to),
						eq(orders.paymentStatus, 'unpaid'),
						eq(orders.status, 'open'),
					),
				),
			db
				.select({ value: count() })
				.from(discounts)
				.where(
					and(
						eq(discounts.restaurantId, workspace.primaryBranch.id),
						eq(discounts.isActive, true),
					),
				),
			db
				.select({
					value: sql<number>`count(distinct ${itemBranches.itemId})`,
				})
				.from(itemBranches)
				.where(
					and(
						inArray(itemBranches.restaurantId, branchIds),
						eq(itemBranches.trackInventory, true),
						lte(itemBranches.stock, 5),
					),
				),
		]);
		const normalizedSummary = (
			row: (typeof currentRows)[number] | undefined,
			costOfGoodsSold: number,
		) => {
			const orderCount = numberValue(row?.orderCount);
			const netSales = numberValue(row?.netSales);
			const taxes = numberValue(row?.taxes);
			return {
				orderCount,
				grossSales: numberValue(row?.grossSales),
				discounts: numberValue(row?.discounts),
				netSales,
				taxes,
				costOfGoodsSold,
				grossProfit: netSales - taxes - costOfGoodsSold,
				averageOrder: orderCount ? Math.round(netSales / orderCount) : 0,
				customersServed: numberValue(row?.customersServed),
			};
		};
		const trendByDate = new Map(
			trendRows.map((row) => [
				row.date,
				{
					date: row.date,
					sales: numberValue(row.sales),
					orders: numberValue(row.orders),
				},
			]),
		);
		return {
			restaurant: {
				id: workspace.business.id,
				name: workspace.business.name,
				currency: workspace.business.currency,
				timeZone:
					selectedBranches[0]?.timeZone ?? workspace.activeBranch.timeZone,
			},
			branches: workspace.branches.map((branch) => ({
				id: branch.id,
				name: branch.name,
				isPrimary: branch.isPrimary,
			})),
			range,
			summary: normalizedSummary(
				currentRows[0],
				numberValue(currentCostRows[0]?.value),
			),
			previous: normalizedSummary(
				previousRows[0],
				numberValue(previousCostRows[0]?.value),
			),
			trend: range.dates.map(
				(date) => trendByDate.get(date) ?? { date, sales: 0, orders: 0 },
			),
			payments: paymentRows.map((row) => ({
				method: row.method,
				amount: numberValue(row.amount),
				count: numberValue(row.count),
			})),
			orderTypes: orderTypeRows.map((row) => ({
				type: row.type,
				orders: numberValue(row.orders),
				sales: numberValue(row.sales),
			})),
			topItems: topItemRows.map((row) => ({
				itemId: row.itemId,
				name: row.name,
				quantity: numberValue(row.quantity),
				sales: numberValue(row.sales),
			})),
			operations: {
				outstandingOrders: numberValue(outstandingRows[0]?.orders),
				outstandingValue: numberValue(outstandingRows[0]?.value),
				activeDiscounts: numberValue(activeDiscountRows[0]?.value),
				lowStockItems: numberValue(lowStockRows[0]?.value),
			},
		};
	});

export const setupRestaurant = procedure
	.input(
		z.object({
			name: z.string().trim().min(2).max(80),
			description: z.string().trim().max(500),
			currency: z
				.string()
				.trim()
				.length(3)
				.transform((value) => value.toUpperCase()),
		}),
	)
	.handler(async ({ context, input }) => {
		const user = await requireUser(context.headers);
		const existing = await db.query.restaurants.findFirst({
			where: eq(restaurants.ownerId, user.id),
		});
		if (existing) return existing;
		const restaurantSlug = await uniqueSlug(input.name, async (slug) =>
			Boolean(
				await db.query.restaurants.findFirst({
					where: eq(restaurants.slug, slug),
				}),
			),
		);
		const restaurant = {
			id: ulid(),
			ownerId: user.id,
			name: input.name,
			slug: restaurantSlug,
			description: { en: input.description },
			currency: input.currency,
			logoUrl: null,
			coverUrl: null,
			website: '',
			loyaltyEnabled: false,
			isPrimary: true,
		};
		await db.insert(restaurants).values(restaurant);
		await db.insert(restaurantMembers).values({
			id: ulid(),
			restaurantId: restaurant.id,
			userId: user.id,
			role: 'super_admin',
		});
		const setupUser = await db.query.users.findFirst({
			where: eq(users.id, user.id),
		});
		await db
			.update(users)
			.set({
				lastAccessBranchId: restaurant.id,
				...(!setupUser?.posPin
					? { posPin: generatePosPin(), posPinChangedAt: new Date() }
					: {}),
			})
			.where(eq(users.id, user.id));
		return restaurant;
	});

export const inventory = procedure.handler(async ({ context }) => {
	await requirePermission(context.headers, 'catalog');
	const data = await dashboardData(context.headers);
	const assignments = await db
		.select()
		.from(itemBranches)
		.where(
			inArray(
				itemBranches.restaurantId,
				data.branches.map((branch) => branch.id),
			),
		);
	return { ...data, assignments };
});

export const listItemCategoryFilters = procedure.handler(
	async ({ context }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		return db
			.select({ id: categories.id, name: categories.name })
			.from(categories)
			.where(eq(categories.restaurantId, business.id))
			.orderBy(asc(categories.sortOrder), asc(categories.name));
	},
);

export const listItems = procedure
	.input(
		cursorListInput.extend({
			status: z
				.enum(['all', 'visible', 'hidden', 'out_of_stock'])
				.default('all'),
			inventory: z.enum(['all', 'tracked', 'untracked']).default('all'),
			categoryId: z.string().min(1).optional(),
			sort: catalogListSort.default('updated_desc'),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const baseConditions = [eq(items.restaurantId, business.id)];
		if (input.search)
			baseConditions.push(
				sql`(lower(json_extract(${items.name}, '$.en')) like ${contains(input.search)} or lower(json_extract(${items.name}, '$.so')) like ${contains(input.search)})`,
			);
		if (input.status === 'visible')
			baseConditions.push(eq(items.isVisible, true));
		if (input.status === 'hidden')
			baseConditions.push(eq(items.isVisible, false));
		if (input.status === 'out_of_stock')
			baseConditions.push(eq(items.isOutOfStock, true));
		if (input.inventory === 'tracked')
			baseConditions.push(eq(items.trackInventory, true));
		if (input.inventory === 'untracked')
			baseConditions.push(eq(items.trackInventory, false));
		if (input.categoryId)
			baseConditions.push(
				exists(
					db
						.select({ id: itemCategories.id })
						.from(itemCategories)
						.where(
							and(
								eq(itemCategories.itemId, items.id),
								eq(itemCategories.categoryId, input.categoryId),
							),
						),
				),
			);
		const offset = cursorOffset(input.cursor);
		const rows = await db
			.select()
			.from(items)
			.where(and(...baseConditions))
			.orderBy(
				...(input.sort === 'name_asc'
					? [
							asc(sql`lower(json_extract(${items.name}, '$.en'))`),
							asc(items.id),
						]
					: [desc(items.updatedAt), desc(items.id)]),
			)
			.limit(input.limit + 1)
			.offset(offset);
		const totalRows = await db
			.select({ value: count() })
			.from(items)
			.where(and(...baseConditions));
		const visibleRows = rows.slice(0, input.limit);
		const branchCounts = visibleRows.length
			? await db
					.select({
						itemId: itemBranches.itemId,
						value: count(),
					})
					.from(itemBranches)
					.where(
						inArray(
							itemBranches.itemId,
							visibleRows.map((item) => item.id),
						),
					)
					.groupBy(itemBranches.itemId)
			: [];
		const counts = new Map(branchCounts.map((row) => [row.itemId, row.value]));
		return {
			items: visibleRows.map((item) => ({
				...item,
				branchCount: counts.get(item.id) ?? 0,
			})),
			nextCursor:
				rows.length > input.limit ? String(offset + input.limit) : null,
			total: totalRows[0]?.value ?? 0,
		};
	});

export const listCategories = procedure
	.input(
		cursorListInput.extend({
			image: z.enum(['all', 'with', 'without']).default('all'),
			sort: catalogListSort.default('updated_desc'),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const baseConditions = [catalogCategoryAccessCondition(business.id)];
		if (input.search)
			baseConditions.push(
				sql`(lower(json_extract(${categories.name}, '$.en')) like ${contains(input.search)} or lower(json_extract(${categories.name}, '$.so')) like ${contains(input.search)} or lower(${categories.code}) like ${contains(input.search)})`,
			);
		if (input.image === 'with')
			baseConditions.push(isNotNull(categories.imageUrl));
		if (input.image === 'without')
			baseConditions.push(isNull(categories.imageUrl));
		const offset = cursorOffset(input.cursor);
		const rows = await db
			.select()
			.from(categories)
			.where(and(...baseConditions))
			.orderBy(
				...(input.sort === 'name_asc'
					? [
							asc(sql`lower(json_extract(${categories.name}, '$.en'))`),
							asc(categories.id),
						]
					: [desc(categories.updatedAt), desc(categories.id)]),
			)
			.limit(input.limit + 1)
			.offset(offset);
		const totalRows = await db
			.select({ value: count() })
			.from(categories)
			.where(and(...baseConditions));
		const visibleRows = rows.slice(0, input.limit);
		const assignments = visibleRows.length
			? await db
					.select({
						categoryId: itemCategories.categoryId,
						itemId: itemCategories.itemId,
					})
					.from(itemCategories)
					.innerJoin(items, eq(items.id, itemCategories.itemId))
					.where(
						and(
							inArray(
								itemCategories.categoryId,
								visibleRows.map((category) => category.id),
							),
							eq(items.restaurantId, business.id),
						),
					)
			: [];
		const itemIdsByCategory = new Map<string, Set<string>>();
		for (const assignment of assignments) {
			const itemIds =
				itemIdsByCategory.get(assignment.categoryId) ?? new Set<string>();
			itemIds.add(assignment.itemId);
			itemIdsByCategory.set(assignment.categoryId, itemIds);
		}
		return {
			items: visibleRows.map((category) => ({
				...category,
				itemCount: itemIdsByCategory.get(category.id)?.size ?? 0,
			})),
			nextCursor:
				rows.length > input.limit ? String(offset + input.limit) : null,
			total: totalRows[0]?.value ?? 0,
		};
	});

export const createCategory = procedure
	.input(
		z.object({
			name: localizedTextInput(60),
			description: localizedTextInput(400, { englishRequired: false }),
			imageUrl: z.string().url().or(z.literal('')),
			imageBlurHash: z.string().trim().max(200),
			itemIds: z.array(z.string().min(1)).max(500),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		if (await categoryEnglishNameExists(input.name.en, business.id))
			throw new ORPCError('CONFLICT', {
				message: 'A category with this name already exists',
			});
		const existingCategories = await db
			.select({ code: categories.code })
			.from(categories)
			.where(eq(categories.restaurantId, business.id));
		const selectedItems = input.itemIds.length
			? await db
					.select({ id: items.id })
					.from(items)
					.where(
						and(
							eq(items.restaurantId, business.id),
							inArray(items.id, input.itemIds),
						),
					)
			: [];
		if (selectedItems.length !== new Set(input.itemIds).size)
			throw new Error('One or more items are invalid');
		const category = {
			id: ulid(),
			restaurantId: business.id,
			name: input.name,
			code: nextEntityCode(
				'CAT',
				existingCategories.map((row) => row.code),
			),
			slug: await uniqueSlug(input.name.en, async (slug) =>
				Boolean(
					await db.query.categories.findFirst({
						where: and(
							eq(categories.restaurantId, business.id),
							eq(categories.slug, slug),
						),
					}),
				),
			),
			description: input.description,
			imageUrl: input.imageUrl || null,
			imageBlurHash: input.imageUrl ? input.imageBlurHash || null : null,
			sortOrder: 0,
		};
		await db.batch([
			db.insert(categories).values(category),
			...(selectedItems.length
				? [
						db.insert(itemCategories).values(
							selectedItems.map((item) => ({
								id: ulid(),
								itemId: item.id,
								categoryId: category.id,
							})),
						),
						db
							.update(items)
							.set({ categoryId: category.id })
							.where(
								and(
									inArray(
										items.id,
										selectedItems.map((item) => item.id),
									),
									isNull(items.categoryId),
								),
							),
					]
				: []),
		]);
		return category;
	});

export const updateCategory = procedure
	.input(
		z.object({
			id: z.string(),
			name: localizedTextInput(60),
			description: localizedTextInput(400, { englishRequired: false }),
			imageUrl: z.string().url().or(z.literal('')),
			imageBlurHash: z.string().trim().max(200),
			itemIds: z.array(z.string().min(1)).max(500),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const row = await db.query.categories.findFirst({
			where: and(
				eq(categories.id, input.id),
				catalogCategoryAccessCondition(business.id),
			),
		});
		if (!row) throw new Error('Category not found');
		if (await categoryEnglishNameExists(input.name.en, business.id, row.id))
			throw new ORPCError('CONFLICT', {
				message: 'A category with this name already exists',
			});
		const selectedItems = input.itemIds.length
			? await db
					.select({ id: items.id })
					.from(items)
					.where(
						and(
							eq(items.restaurantId, business.id),
							inArray(items.id, input.itemIds),
						),
					)
			: [];
		if (selectedItems.length !== new Set(input.itemIds).size)
			throw new Error('One or more items are invalid');
		const selectedItemIds = selectedItems.map((item) => item.id);
		await db.batch([
			db
				.update(categories)
				.set({
					name: input.name,
					description: input.description,
					imageUrl: input.imageUrl || null,
					imageBlurHash: input.imageUrl ? input.imageBlurHash || null : null,
				})
				.where(eq(categories.id, row.id)),
			db.delete(itemCategories).where(eq(itemCategories.categoryId, row.id)),
			...(selectedItems.length
				? [
						db.insert(itemCategories).values(
							selectedItems.map((item) => ({
								id: ulid(),
								itemId: item.id,
								categoryId: row.id,
							})),
						),
						db
							.update(items)
							.set({ categoryId: row.id })
							.where(
								and(
									inArray(items.id, selectedItemIds),
									isNull(items.categoryId),
								),
							),
					]
				: []),
			db
				.update(items)
				.set({ categoryId: null })
				.where(
					and(
						eq(items.categoryId, row.id),
						selectedItemIds.length
							? notInArray(items.id, selectedItemIds)
							: undefined,
					),
				),
		]);
		return { ...row, ...input };
	});

export const deleteCategory = procedure
	.input(z.object({ id: z.string() }))
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const row = await db.query.categories.findFirst({
			where: and(
				eq(categories.id, input.id),
				catalogCategoryAccessCondition(business.id),
			),
		});
		if (!row) throw new Error('Category not found');
		await db.batch([
			db
				.update(items)
				.set({ categoryId: null })
				.where(eq(items.categoryId, row.id)),
			db.delete(categories).where(eq(categories.id, row.id)),
		]);
		return { id: row.id };
	});

export const createItem = procedure
	.input(
		z.object({
			categoryIds: z.array(z.string()),
			name: localizedTextInput(100),
			description: localizedTextInput(400, { englishRequired: false }),
			costPrice: z.number().min(0).max(100000),
			salePrice: z.number().min(0).max(100000),
			imageUrl: z.string().trim().url().or(z.literal('')),
			imageBlurHash: z.string().trim().max(200),
			stock: z.number().int().min(0),
			trackInventory: z.boolean(),
			onlineOrderingEnabled: z.boolean(),
			adjustablePrice: z.boolean(),
			isVisible: z.boolean(),
			isOutOfStock: z.boolean(),
			branchIds: z.array(z.string()).min(1),
			availableBranchIds: z.array(z.string()),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const branches = await allBusinessBranches(business.id);
		if (await itemEnglishNameExists(input.name.en, business.id))
			throw new ORPCError('CONFLICT', {
				message: 'An item with this name already exists',
			});
		const allowedBranchIds = new Set(branches.map((branch) => branch.id));
		const targetBranchIds = [...new Set(input.branchIds)];
		if (
			targetBranchIds.length !== input.branchIds.length ||
			targetBranchIds.some((id) => !allowedBranchIds.has(id))
		)
			throw new Error('Invalid branch assignment');
		const availableBranchIds = new Set(input.availableBranchIds);
		if (
			availableBranchIds.size !== input.availableBranchIds.length ||
			input.availableBranchIds.some((id) => !targetBranchIds.includes(id))
		)
			throw new Error('Invalid branch availability');
		const validCategories = input.categoryIds.length
			? await db
					.select()
					.from(categories)
					.where(
						and(
							inArray(categories.id, input.categoryIds),
							catalogCategoryAccessCondition(business.id),
						),
					)
			: [];
		if (validCategories.length !== new Set(input.categoryIds).size)
			throw new Error('One or more categories are invalid');
		const itemId = ulid();
		const inventory = inventoryValues(
			input.trackInventory,
			input.stock,
			input.isOutOfStock,
		);
		await db.batch([
			db.insert(items).values({
				id: itemId,
				restaurantId: business.id,
				categoryId: validCategories[0]?.id ?? null,
				name: input.name,
				slug: await uniqueSlug(input.name.en, async (slug) =>
					Boolean(
						await db.query.items.findFirst({
							where: and(
								eq(items.restaurantId, business.id),
								eq(items.slug, slug),
							),
						}),
					),
				),
				description: input.description,
				costPrice: toMinorUnits(input.costPrice),
				salePrice: toMinorUnits(input.salePrice),
				imageUrl: input.imageUrl || null,
				imageBlurHash: input.imageUrl ? input.imageBlurHash || null : null,
				stock: inventory.stock,
				trackInventory: input.trackInventory,
				onlineOrderingEnabled: input.onlineOrderingEnabled,
				adjustablePrice: input.adjustablePrice,
				isVisible: input.isVisible,
				isOutOfStock: inventory.isOutOfStock,
			}),
			...(validCategories.length
				? [
						db.insert(itemCategories).values(
							validCategories.map((category) => ({
								id: ulid(),
								itemId,
								categoryId: category.id,
							})),
						),
					]
				: []),
			db.insert(itemBranches).values(
				targetBranchIds.map((restaurantId) => ({
					id: ulid(),
					itemId,
					restaurantId,
					trackInventory: input.trackInventory,
					stock: inventory.stock,
					isAvailable: availableBranchIds.has(restaurantId),
				})),
			),
		]);
		return { id: itemId };
	});

export const updateItem = procedure
	.input(
		z.object({
			id: z.string(),
			categoryIds: z.array(z.string()),
			name: localizedTextInput(100),
			description: localizedTextInput(400, { englishRequired: false }),
			costPrice: z.number().min(0),
			salePrice: z.number().min(0),
			imageUrl: z.string().url().or(z.literal('')),
			imageBlurHash: z.string().trim().max(200),
			trackInventory: z.boolean(),
			onlineOrderingEnabled: z.boolean(),
			adjustablePrice: z.boolean(),
			isVisible: z.boolean(),
			isOutOfStock: z.boolean(),
			branchIds: z.array(z.string()).min(1),
			availableBranchIds: z.array(z.string()),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const branches = await allBusinessBranches(business.id);
		const branchIds = branches.map((branch) => branch.id);
		const item = await accessibleCatalogItem(input.id, business.id);
		if (!item) throw new Error('Item not found');
		if (await itemEnglishNameExists(input.name.en, business.id, item.id))
			throw new ORPCError('CONFLICT', {
				message: 'An item with this name already exists',
			});
		const targetBranchIds = [...new Set(input.branchIds)];
		if (
			targetBranchIds.length !== input.branchIds.length ||
			targetBranchIds.some((id) => !branchIds.includes(id))
		)
			throw new Error('Invalid branch assignment');
		const availableBranchIds = new Set(input.availableBranchIds);
		if (
			availableBranchIds.size !== input.availableBranchIds.length ||
			input.availableBranchIds.some((id) => !targetBranchIds.includes(id))
		)
			throw new Error('Invalid branch availability');
		const validCategories = input.categoryIds.length
			? await db
					.select()
					.from(categories)
					.where(
						and(
							inArray(categories.id, input.categoryIds),
							catalogCategoryAccessCondition(business.id),
						),
					)
			: [];
		if (validCategories.length !== new Set(input.categoryIds).size)
			throw new Error('One or more categories are invalid');
		const currentAssignments = await db
			.select()
			.from(itemBranches)
			.where(eq(itemBranches.itemId, item.id));
		const currentByBranch = new Map(
			currentAssignments.map((assignment) => [
				assignment.restaurantId,
				assignment,
			]),
		);
		const itemWrite = db
			.update(items)
			.set({
				categoryId: validCategories[0]?.id ?? null,
				name: input.name,
				description: input.description,
				costPrice: toMinorUnits(input.costPrice),
				salePrice: toMinorUnits(input.salePrice),
				imageUrl: input.imageUrl || null,
				imageBlurHash: input.imageUrl ? input.imageBlurHash || null : null,
				trackInventory: input.trackInventory,
				onlineOrderingEnabled: input.onlineOrderingEnabled,
				adjustablePrice: input.adjustablePrice,
				isVisible: input.isVisible,
				isOutOfStock: inventoryValues(
					input.trackInventory,
					item.stock,
					input.isOutOfStock,
				).isOutOfStock,
			})
			.where(eq(items.id, item.id));
		const categoryWrites = [
			db.delete(itemCategories).where(eq(itemCategories.itemId, item.id)),
			...(validCategories.length
				? [
						db.insert(itemCategories).values(
							validCategories.map((category) => ({
								id: ulid(),
								itemId: item.id,
								categoryId: category.id,
							})),
						),
					]
				: []),
		];
		const assignmentWrites = targetBranchIds.map((restaurantId) => {
			const existing = currentByBranch.get(restaurantId);
			return existing
				? db
						.update(itemBranches)
						.set({
							trackInventory: input.trackInventory,
							isAvailable: availableBranchIds.has(restaurantId),
						})
						.where(eq(itemBranches.id, existing.id))
				: db.insert(itemBranches).values({
						id: ulid(),
						itemId: item.id,
						restaurantId,
						trackInventory: input.trackInventory,
						stock: inventoryValues(input.trackInventory, item.stock).stock,
						isAvailable: availableBranchIds.has(restaurantId),
					});
		});
		const removedAssignmentIds = currentAssignments
			.filter(
				(assignment) => !targetBranchIds.includes(assignment.restaurantId),
			)
			.map((assignment) => assignment.id);
		await db.batch([
			itemWrite,
			...categoryWrites,
			...assignmentWrites,
			...(removedAssignmentIds.length
				? [
						db
							.delete(itemBranches)
							.where(inArray(itemBranches.id, removedAssignmentIds)),
					]
				: []),
		]);
		return { id: item.id };
	});

export const deleteItem = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const item = await accessibleCatalogItem(input.id, business.id);
		if (!item) throw new Error('Item not found');
		await db.delete(items).where(eq(items.id, item.id));
		return { id: item.id };
	});

export const createVariantGroup = procedure
	.input(
		z.object({
			itemId: z.string().min(1),
			name: localizedTextInput(80, { englishRequired: false }),
			displayType: z.enum(['pills', 'select', 'radio', 'checkboxes']),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const item = await accessibleCatalogItem(input.itemId, business.id);
		if (!item) throw new Error('Item not found');
		const group = {
			id: ulid(),
			restaurantId: item.restaurantId,
			itemId: item.id,
			name: input.name,
			displayType: input.displayType,
			sortOrder: 0,
		} as const;
		await db.insert(variantGroups).values(group);
		return group;
	});

export const updateVariantGroup = procedure
	.input(
		z.object({
			id: z.string().min(1),
			name: localizedTextInput(80, { englishRequired: false }),
			displayType: z.enum(['pills', 'select', 'radio', 'checkboxes']),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const group = await db.query.variantGroups.findFirst({
			where: eq(variantGroups.id, input.id),
		});
		if (!group) throw new Error('Variant group not found');
		const item = await accessibleCatalogItem(group.itemId, business.id);
		if (!item) throw new Error('Variant group not found');
		await db
			.update(variantGroups)
			.set({
				name: input.name,
				displayType: input.displayType,
			})
			.where(eq(variantGroups.id, group.id));
		return { id: group.id };
	});

export const deleteVariantGroup = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const group = await db.query.variantGroups.findFirst({
			where: eq(variantGroups.id, input.id),
		});
		if (!group) throw new Error('Variant group not found');
		const item = await accessibleCatalogItem(group.itemId, business.id);
		if (!item) throw new Error('Variant group not found');
		await db.delete(variantGroups).where(eq(variantGroups.id, group.id));
		return { id: group.id };
	});

export const createVariant = procedure
	.input(
		z.object({
			itemId: z.string().min(1),
			groupId: z.string().min(1),
			name: localizedTextInput(80),
			costPrice: z.number().min(0).max(100000).nullable(),
			salePrice: z.number().min(0).max(100000).nullable(),
			isAddonPrice: z.boolean(),
			stock: z.number().int().min(0),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const item = await accessibleCatalogItem(input.itemId, business.id);
		if (!item) throw new Error('Item not found');
		const group = await db.query.variantGroups.findFirst({
			where: and(
				eq(variantGroups.id, input.groupId),
				eq(variantGroups.itemId, item.id),
			),
		});
		if (!group) throw new Error('Variant group not found');
		const variant = {
			id: ulid(),
			restaurantId: item.restaurantId,
			itemId: item.id,
			groupId: group.id,
			name: input.name,
			costPrice:
				input.costPrice === null ? null : toMinorUnits(input.costPrice),
			salePrice:
				input.salePrice === null ? null : toMinorUnits(input.salePrice),
			isAddonPrice: input.isAddonPrice,
			stock: item.trackInventory ? input.stock : 0,
			isAvailable: true,
		};
		await db.insert(variants).values(variant);
		return variant;
	});

export const updateVariant = procedure
	.input(
		z.object({
			id: z.string(),
			name: localizedTextInput(80),
			costPrice: z.number().min(0).nullable(),
			salePrice: z.number().min(0).nullable(),
			isAddonPrice: z.boolean(),
			stock: z.number().int().min(0),
			isAvailable: z.boolean(),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const variant = await db.query.variants.findFirst({
			where: eq(variants.id, input.id),
		});
		if (!variant) throw new Error('Variant not found');
		const item = await accessibleCatalogItem(variant.itemId, business.id);
		if (!item) throw new Error('Variant not found');
		await db
			.update(variants)
			.set({
				name: input.name,
				costPrice:
					input.costPrice === null ? null : toMinorUnits(input.costPrice),
				salePrice:
					input.salePrice === null ? null : toMinorUnits(input.salePrice),
				isAddonPrice: input.isAddonPrice,
				stock: input.stock,
				isAvailable: input.isAvailable,
			})
			.where(eq(variants.id, variant.id));
		return { id: variant.id };
	});

export const deleteVariant = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const variant = await db.query.variants.findFirst({
			where: eq(variants.id, input.id),
		});
		if (!variant) throw new Error('Variant not found');
		const item = await accessibleCatalogItem(variant.itemId, business.id);
		if (!item) throw new Error('Variant not found');
		await db.delete(variants).where(eq(variants.id, variant.id));
		return { id: variant.id };
	});

export const toggleItem = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const item = await accessibleCatalogItem(input.id, business.id);
		if (!item) throw new Error('Item not found');
		await db
			.update(items)
			.set({ isAvailable: !item.isAvailable })
			.where(eq(items.id, item.id));
		return { id: item.id, isAvailable: !item.isAvailable };
	});

export const adjustVariantStock = procedure
	.input(
		z.object({
			id: z.string().min(1),
			adjustment: z.number().int().min(-1000).max(1000),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'catalog');
		const variant = await db.query.variants.findFirst({
			where: eq(variants.id, input.id),
		});
		if (!variant) throw new Error('Variant not found');
		const item = await accessibleCatalogItem(variant.itemId, business.id);
		if (!item) throw new Error('Variant not found');
		const stock = Math.max(0, variant.stock + input.adjustment);
		await db.update(variants).set({ stock }).where(eq(variants.id, variant.id));
		await db.update(items).set({ stock }).where(eq(items.id, variant.itemId));
		return { id: variant.id, stock };
	});

export const listDiscounts = procedure
	.input(
		cursorListInput.extend({
			status: z.enum(['all', 'active', 'inactive']).default('all'),
			type: z.enum(['all', 'percentage', 'fixed']).default('all'),
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'discounts');
		const restaurant = workspace.business;
		const accessibleBranchIds = workspace.branches.map((branch) => branch.id);
		const baseConditions = [eq(discounts.restaurantId, restaurant.id)];
		const accessibleScopeCondition = or(
			eq(discounts.allBranches, true),
			exists(
				db
					.select({ id: discountBranches.id })
					.from(discountBranches)
					.where(
						and(
							eq(discountBranches.discountId, discounts.id),
							inArray(discountBranches.restaurantId, accessibleBranchIds),
						),
					),
			),
		);
		if (accessibleScopeCondition) baseConditions.push(accessibleScopeCondition);
		if (input.search)
			baseConditions.push(
				sql`(lower(${discounts.name}) like ${contains(input.search)} or lower(${discounts.code}) like ${contains(input.search)})`,
			);
		if (input.status === 'active')
			baseConditions.push(eq(discounts.isActive, true));
		if (input.status === 'inactive')
			baseConditions.push(eq(discounts.isActive, false));
		if (input.type !== 'all')
			baseConditions.push(eq(discounts.type, input.type));
		const pageConditions = [...baseConditions];
		if (input.cursor) pageConditions.push(lt(discounts.id, input.cursor));
		const [rows, totalRows, businessBranchRows] = await Promise.all([
			db
				.select()
				.from(discounts)
				.where(and(...pageConditions))
				.orderBy(desc(discounts.id))
				.limit(input.limit + 1),
			db
				.select({ value: count() })
				.from(discounts)
				.where(and(...baseConditions)),
			db
				.select({ id: restaurants.id })
				.from(restaurants)
				.where(
					and(
						isNull(restaurants.disabledAt),
						or(
							eq(restaurants.id, restaurant.id),
							eq(restaurants.parentRestaurantId, restaurant.id),
						),
					),
				),
		]);
		const scopeRows = rows.length
			? await db
					.select({
						discountId: discountBranches.discountId,
						restaurantId: discountBranches.restaurantId,
					})
					.from(discountBranches)
					.where(
						inArray(
							discountBranches.discountId,
							rows.map((row) => row.id),
						),
					)
			: [];
		const accessibleBranchSet = new Set(accessibleBranchIds);
		const canManageAllBranches = businessBranchRows.every((branch) =>
			accessibleBranchSet.has(branch.id),
		);
		return toCursorPage(
			rows.map((row) => {
				const assignments = scopeRows.filter(
					(scope) => scope.discountId === row.id,
				);
				return {
					...row,
					branchCount: assignments.filter((scope) =>
						accessibleBranchSet.has(scope.restaurantId),
					).length,
					canManage: row.allBranches
						? canManageAllBranches
						: assignments.every((scope) =>
								accessibleBranchSet.has(scope.restaurantId),
							),
				};
			}),
			input.limit,
			totalRows[0]?.value ?? 0,
			(discount) => discount.id,
		);
	});

export const getDiscount = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'discounts');
		const restaurant = workspace.business;
		const discount = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, restaurant.id),
			),
		});
		if (!discount) throw new Error('Discount not found');
		const scope = await discountScopeDetails(discount, workspace);
		if (!scope.canAccess)
			throw new ORPCError('NOT_FOUND', { message: 'Discount not found' });
		return {
			...discount,
			branchIds: scope.visibleBranchIds,
			canManage: scope.canManage,
		};
	});

export const createDiscount = procedure
	.input(discountInput)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'discounts');
		const restaurant = workspace.business;
		const branchIds = await resolveDiscountScope(
			workspace,
			input.allBranches,
			input.branchIds,
		);
		const row = {
			id: ulid(),
			restaurantId: restaurant.id,
			name: input.name,
			code: input.code,
			type: input.type,
			value: storedDiscountValue(input.type, input.value),
			allBranches: input.allBranches,
			isActive: true,
			usageCount: 0,
			createdAt: new Date(),
		} as const;
		await db.batch([
			db.insert(discounts).values(row),
			...(branchIds.length
				? [
						db.insert(discountBranches).values(
							branchIds.map((restaurantId) => ({
								id: ulid(),
								discountId: row.id,
								restaurantId,
							})),
						),
					]
				: []),
		]);
		return row;
	});

export const toggleDiscount = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'discounts');
		const restaurant = workspace.business;
		const discount = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, restaurant.id),
			),
		});
		if (!discount) throw new Error('Discount not found');
		const scope = await discountScopeDetails(discount, workspace);
		await resolveDiscountScope(
			workspace,
			discount.allBranches,
			scope.branchIds,
		);
		await db
			.update(discounts)
			.set({ isActive: !discount.isActive })
			.where(eq(discounts.id, discount.id));
		return { id: discount.id, isActive: !discount.isActive };
	});

export const updateDiscount = procedure
	.input(discountInput.extend({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'discounts');
		const restaurant = workspace.business;
		const discount = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, restaurant.id),
			),
		});
		if (!discount) throw new Error('Discount not found');
		const currentScope = await discountScopeDetails(discount, workspace);
		await resolveDiscountScope(
			workspace,
			discount.allBranches,
			currentScope.branchIds,
		);
		const branchIds = await resolveDiscountScope(
			workspace,
			input.allBranches,
			input.branchIds,
		);
		await db.batch([
			db
				.update(discounts)
				.set({
					name: input.name,
					code: input.code,
					type: input.type,
					value: storedDiscountValue(input.type, input.value),
					allBranches: input.allBranches,
				})
				.where(eq(discounts.id, discount.id)),
			db
				.delete(discountBranches)
				.where(eq(discountBranches.discountId, discount.id)),
			...(branchIds.length
				? [
						db.insert(discountBranches).values(
							branchIds.map((restaurantId) => ({
								id: ulid(),
								discountId: discount.id,
								restaurantId,
							})),
						),
					]
				: []),
		]);
		return { id: discount.id };
	});

export const deleteDiscount = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'discounts');
		const restaurant = workspace.business;
		const discount = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, restaurant.id),
			),
		});
		if (!discount) throw new Error('Discount not found');
		const scope = await discountScopeDetails(discount, workspace);
		await resolveDiscountScope(
			workspace,
			discount.allBranches,
			scope.branchIds,
		);
		await db.delete(discounts).where(eq(discounts.id, discount.id));
		return { id: discount.id };
	});

export const listCustomers = procedure
	.input(
		cursorListInput.extend({
			activity: z.enum(['all', 'new', 'repeat']).default('all'),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business: restaurant } = await requirePermission(
			context.headers,
			'customers',
		);
		const baseConditions = [eq(customers.restaurantId, restaurant.id)];
		if (input.search)
			baseConditions.push(
				sql`(lower(${customers.name}) like ${contains(input.search)} or lower(${customers.email}) like ${contains(input.search)} or lower(${customers.phone}) like ${contains(input.search)})`,
			);
		if (input.activity === 'new')
			baseConditions.push(eq(customers.orderCount, 0));
		if (input.activity === 'repeat')
			baseConditions.push(sql`${customers.orderCount} > 0`);
		const pageConditions = [...baseConditions];
		if (input.cursor) pageConditions.push(lt(customers.id, input.cursor));
		const rows = await db
			.select()
			.from(customers)
			.where(and(...pageConditions))
			.orderBy(desc(customers.id))
			.limit(input.limit + 1);
		const totalRows = await db
			.select({ value: count() })
			.from(customers)
			.where(and(...baseConditions));
		return toCursorPage(
			rows,
			input.limit,
			totalRows[0]?.value ?? 0,
			(customer) => customer.id,
		);
	});

export const getCustomer = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business: restaurant } = await requirePermission(
			context.headers,
			'customers',
		);
		const rows = await db
			.select({ customer: customers, hasOrders: customerHasOrders() })
			.from(customers)
			.where(
				and(
					eq(customers.id, input.id),
					eq(customers.restaurantId, restaurant.id),
				),
			)
			.limit(1);
		const row = rows[0];
		if (!row) throw new Error('Customer not found');
		return { ...row.customer, hasOrders: Boolean(row.hasOrders) };
	});

export const createCustomer = procedure
	.input(
		z
			.object({
				name: z.string().trim().min(1).max(100),
				email: z.string().trim().email().or(z.literal('')),
				phone: z.string().trim().max(40),
				notes: z.string().trim().max(500),
			})
			.refine((value) => value.phone || value.email, {
				message: 'Enter a phone number or email address',
				path: ['phone'],
			}),
	)
	.handler(async ({ context, input }) => {
		const { business: restaurant, user } = await requirePermission(
			context.headers,
			'customers',
		);
		const identity = customerIdentityValues(input);
		await assertUniqueCustomerIdentity({
			restaurantId: restaurant.id,
			phoneKey: identity.phoneKey,
			email: identity.email,
		});
		const row = {
			id: ulid(),
			restaurantId: restaurant.id,
			createdByUserId: user.id,
			name: input.name,
			...identity,
			notes: input.notes,
			orderCount: 0,
			totalSpentInCents: 0,
			createdAt: new Date(),
		};
		try {
			await db.insert(customers).values(row);
		} catch (cause) {
			throwCustomerIdentityConstraint(cause);
		}
		return row;
	});

export const updateCustomer = procedure
	.input(
		z
			.object({
				id: z.string().min(1),
				name: z.string().trim().min(1).max(100),
				email: z.string().trim().email().or(z.literal('')),
				phone: z.string().trim().max(40),
				notes: z.string().trim().max(500),
			})
			.refine((value) => value.phone || value.email, {
				message: 'Enter a phone number or email address',
				path: ['phone'],
			}),
	)
	.handler(async ({ context, input }) => {
		const { business: restaurant } = await requirePermission(
			context.headers,
			'customers',
		);
		const customer = await db.query.customers.findFirst({
			where: and(
				eq(customers.id, input.id),
				eq(customers.restaurantId, restaurant.id),
			),
		});
		if (!customer) throw new Error('Customer not found');
		const identity = customerIdentityValues(input);
		await assertUniqueCustomerIdentity({
			restaurantId: restaurant.id,
			phoneKey: identity.phoneKey,
			email: identity.email,
			excludeCustomerId: customer.id,
		});
		try {
			await db
				.update(customers)
				.set({
					name: input.name,
					...identity,
					notes: input.notes,
				})
				.where(eq(customers.id, customer.id));
		} catch (cause) {
			throwCustomerIdentityConstraint(cause);
		}
		return { id: customer.id };
	});

export const deleteCustomer = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business: restaurant } = await requirePermission(
			context.headers,
			'customers',
		);
		return deleteCustomerRecord({
			customerId: input.id,
			restaurantId: restaurant.id,
		});
	});

export const setCustomerStatus = procedure
	.input(
		z.object({
			id: z.string().min(1),
			status: z.enum(['active', 'banned']),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business: restaurant, user } = await requirePermission(
			context.headers,
			'customers',
		);
		const updated = await db
			.update(customers)
			.set({
				status: input.status,
				bannedAt: input.status === 'banned' ? new Date() : null,
				bannedByUserId: input.status === 'banned' ? user.id : null,
			})
			.where(
				and(
					eq(customers.id, input.id),
					eq(customers.restaurantId, restaurant.id),
				),
			)
			.returning({ id: customers.id, status: customers.status });
		if (!updated[0]) throw new Error('Customer not found');
		return updated[0];
	});

export const getCustomerBalanceHistory = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business: restaurant } = await requirePermission(
			context.headers,
			'customers',
		);
		const customer = await db.query.customers.findFirst({
			where: and(
				eq(customers.id, input.id),
				eq(customers.restaurantId, restaurant.id),
			),
		});
		if (!customer) throw new Error('Customer not found');
		const transactions = await db
			.select()
			.from(customerBalanceTransactions)
			.where(eq(customerBalanceTransactions.customerId, customer.id))
			.orderBy(desc(customerBalanceTransactions.id))
			.limit(100);
		return { customer, transactions };
	});

export const adjustCustomerBalance = procedure
	.input(
		z.object({
			id: z.string().min(1),
			operation: z.enum(['add', 'deduct']),
			balance: z.enum(['credit', 'points']),
			amount: z.number().positive().max(100000),
			note: z.string().trim().min(2).max(200),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business: restaurant, user } = await requirePermission(
			context.headers,
			'customers',
		);
		const customer = await db.query.customers.findFirst({
			where: and(
				eq(customers.id, input.id),
				eq(customers.restaurantId, restaurant.id),
			),
		});
		if (!customer) throw new Error('Customer not found');
		if (input.balance === 'points' && !Number.isInteger(input.amount))
			throw new Error('Points must be a whole number');
		const direction = input.operation === 'add' ? 1 : -1;
		const creditAmount =
			input.balance === 'credit' ? toMinorUnits(input.amount) * direction : 0;
		const pointsAmount =
			input.balance === 'points' ? input.amount * direction : 0;
		const creditBalance = customer.creditBalance + creditAmount;
		const loyaltyPoints = customer.loyaltyPoints + pointsAmount;
		if (creditBalance < 0)
			throw new Error('You cannot deduct more than the available credit');
		if (loyaltyPoints < 0)
			throw new Error('You cannot deduct more than the available points');
		const balanceStateMatches = and(
			eq(customers.creditBalance, customer.creditBalance),
			eq(customers.loyaltyPoints, customer.loyaltyPoints),
			eq(customers.lifetimeLoyaltyPoints, customer.lifetimeLoyaltyPoints),
		);
		try {
			await db.batch([
				db
					.update(customers)
					.set({
						creditBalance: sql<number>`case when ${balanceStateMatches} then ${creditBalance} else null end`,
						loyaltyPoints,
						lifetimeLoyaltyPoints:
							customer.lifetimeLoyaltyPoints + Math.max(0, pointsAmount),
					})
					.where(
						and(
							eq(customers.id, customer.id),
							eq(customers.restaurantId, restaurant.id),
						),
					),
				db.insert(customerBalanceTransactions).values({
					id: ulid(),
					restaurantId: restaurant.id,
					customerId: customer.id,
					createdById: user.id,
					kind: creditAmount > 0 ? 'credit_award' : 'manual_adjustment',
					creditAmount,
					pointsAmount,
					note: input.note,
				}),
			]);
		} catch (cause) {
			const latest = await db.query.customers.findFirst({
				where: and(
					eq(customers.id, customer.id),
					eq(customers.restaurantId, restaurant.id),
				),
			});
			if (
				!latest ||
				latest.creditBalance !== customer.creditBalance ||
				latest.loyaltyPoints !== customer.loyaltyPoints ||
				latest.lifetimeLoyaltyPoints !== customer.lifetimeLoyaltyPoints
			)
				throw new ORPCError('CONFLICT', {
					message:
						'This customer balance changed on another screen. Refresh and try again',
					cause,
				});
			throw cause;
		}
		await writeAuditLogBestEffort({
			restaurantId: restaurant.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'customer.balance_adjusted',
			entityType: 'customer',
			entityId: customer.id,
			metadata: {
				operation: input.operation,
				balance: input.balance,
				creditAmount,
				pointsAmount,
			},
			headers: context.headers,
		});
		return { id: customer.id, creditBalance, loyaltyPoints };
	});

export const profile = procedure.handler(async ({ context }) => {
	const workspace = await requireWorkspace(context.headers);
	const profileUser = await db.query.users.findFirst({
		where: eq(users.id, workspace.user.id),
	});
	return {
		user: workspace.user,
		role: workspace.role,
		permissions: workspace.permissions,
		restaurant: workspace.business,
		lastAccessBranch: workspace.activeBranch,
		hasPosPin: Boolean(profileUser?.posPin),
		posPin: profileUser?.posPin ?? null,
		posPinChangedAt: profileUser?.posPinChangedAt ?? null,
	};
});

export const updateProfile = procedure
	.input(
		z.object({
			name: z
				.string()
				.trim()
				.min(2, 'Name must contain at least 2 characters')
				.max(100),
			image: z
				.string()
				.trim()
				.refine(
					(value) => !value || value.startsWith('/') || URL.canParse(value),
					'Profile image must be a valid URL',
				),
		}),
	)
	.handler(async ({ context, input }) => {
		const user = await requireUser(context.headers);
		await db
			.update(users)
			.set({ name: input.name, image: input.image || null })
			.where(eq(users.id, user.id));
		return { id: user.id };
	});

export const regenerateMyPosPin = procedure.handler(async ({ context }) => {
	const { user, business } = await requireWorkspace(context.headers);
	const generated = generatePosPin();
	await db
		.update(users)
		.set({
			posPin: generated,
			posPinChangedAt: new Date(),
		})
		.where(eq(users.id, user.id));
	await revokePosActorSessions(user.id);
	await writeAuditLogBestEffort({
		restaurantId: business.id,
		actorUserId: user.id,
		actorType: 'staff',
		action: 'pos_pin.regenerated',
		entityType: 'user',
		entityId: user.id,
		headers: context.headers,
	});
	return {
		pin: generated,
		generatedAt: new Date(),
	};
});

export const updateMyPosPin = procedure
	.input(z.object({ pin: posPinSchema }))
	.handler(async ({ context, input }) => {
		const { user, business } = await requireWorkspace(context.headers);
		await db
			.update(users)
			.set({
				posPin: input.pin,
				posPinChangedAt: new Date(),
			})
			.where(eq(users.id, user.id));
		await revokePosActorSessions(user.id);
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'pos_pin.updated',
			entityType: 'user',
			entityId: user.id,
			headers: context.headers,
		});
		return { id: user.id };
	});

const staffSelection = {
	id: restaurantMembers.id,
	userId: users.id,
	name: users.name,
	email: sql<
		string | null
	>`case when ${restaurantMembers.role} = 'cashier' then null else ${users.email} end`.as(
		'email',
	),
	image: users.image,
	role: restaurantMembers.role,
	allBranches: restaurantMembers.allBranches,
	createdAt: restaurantMembers.createdAt,
};

export const listStaff = procedure
	.input(
		cursorListInput.extend({
			role: z
				.enum(['all', 'cashier', 'sales_manager', 'admin', 'super_admin'])
				.default('all'),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'staff');
		const baseConditions = [eq(restaurantMembers.restaurantId, business.id)];
		if (input.search)
			baseConditions.push(
				sql`(lower(${users.name}) like ${contains(input.search)} or lower(${users.email}) like ${contains(input.search)})`,
			);
		if (input.role !== 'all')
			baseConditions.push(eq(restaurantMembers.role, input.role));
		const pageConditions = [...baseConditions];
		if (input.cursor)
			pageConditions.push(lt(restaurantMembers.id, input.cursor));
		const rows = await db
			.select(staffSelection)
			.from(restaurantMembers)
			.innerJoin(users, eq(users.id, restaurantMembers.userId))
			.where(and(...pageConditions))
			.orderBy(desc(restaurantMembers.id))
			.limit(input.limit + 1);
		const totalRows = await db
			.select({ value: count() })
			.from(restaurantMembers)
			.innerJoin(users, eq(users.id, restaurantMembers.userId))
			.where(and(...baseConditions));
		return toCursorPage(
			rows,
			input.limit,
			totalRows[0]?.value ?? 0,
			(member) => member.id,
		);
	});

export const getStaff = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business, branches } = await requirePermission(
			context.headers,
			'staff',
		);
		const rows = await db
			.select({
				...staffSelection,
				posPin: users.posPin,
				posPinChangedAt: users.posPinChangedAt,
			})
			.from(restaurantMembers)
			.innerJoin(users, eq(users.id, restaurantMembers.userId))
			.where(
				and(
					eq(restaurantMembers.id, input.id),
					eq(restaurantMembers.restaurantId, business.id),
				),
			)
			.limit(1);
		const member = rows[0];
		if (!member) throw new Error('Staff member not found');
		const assignments = await db
			.select({ restaurantId: restaurantMemberBranches.restaurantId })
			.from(restaurantMemberBranches)
			.where(eq(restaurantMemberBranches.memberId, member.id));
		return {
			...member,
			hasPosPin: Boolean(member.posPin),
			branchIds: assignments.map((row) => row.restaurantId),
			availableBranches: branches.map((branch) => ({
				id: branch.id,
				name: branch.name,
				isPrimary: branch.isPrimary,
			})),
		};
	});

export const createStaff = procedure
	.input(
		z.object({
			name: z.string().trim().min(2).max(100),
			email: z
				.string()
				.trim()
				.transform((value) => value.toLowerCase())
				.optional()
				.default(''),
			pin: z
				.string()
				.regex(/^\d{4,8}$/, 'PIN must contain between 4 and 8 digits')
				.optional()
				.or(z.literal(''))
				.default(''),
			role: z.enum(staffRoles),
			allBranches: z.boolean(),
			branchIds: z.array(z.string().min(1)),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business, branches, user } = await requirePermission(
			context.headers,
			'staff',
		);
		if (input.role === 'super_admin')
			throw new ORPCError('BAD_REQUEST', {
				message: 'There can only be one super admin',
			});
		const isCashier = input.role === 'cashier';
		if (!isCashier && !z.string().email().safeParse(input.email).success)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Enter a valid email address',
			});
		const cashierUserId = ulid();
		const accountEmail = isCashier
			? `cashier-${cashierUserId.toLowerCase()}@internal.jiko.invalid`
			: input.email;
		let staffUser = isCashier
			? undefined
			: await db.query.users.findFirst({
					where: eq(users.email, accountEmail),
				});
		if (!staffUser) {
			staffUser = {
				id: isCashier ? cashierUserId : ulid(),
				name: input.name,
				email: accountEmail,
				emailVerified: false,
				image: null,
				posPin: null,
				posPinChangedAt: null,
				lastAccessBranchId: null,
				createdAt: new Date(),
				updatedAt: new Date(),
			};
			await db.insert(users).values(staffUser);
		}
		if (staffUser.id === user.id)
			throw new ORPCError('CONFLICT', {
				message: 'The restaurant owner already has full access',
			});
		const existing = await db.query.restaurantMembers.findFirst({
			where: and(
				eq(restaurantMembers.restaurantId, business.id),
				eq(restaurantMembers.userId, staffUser.id),
			),
		});
		if (existing)
			throw new ORPCError('CONFLICT', {
				message: 'This user already belongs to the restaurant',
			});
		const generatedPin = input.pin || generatePosPin();
		if (generatedPin) {
			await db
				.update(users)
				.set({
					posPin: generatedPin,
					posPinChangedAt: new Date(),
				})
				.where(eq(users.id, staffUser.id));
		}
		const branchIds = resolvedStaffBranchIds(
			input.allBranches,
			input.branchIds,
			branches.map((branch) => branch.id),
		);
		const membership = {
			id: ulid(),
			restaurantId: business.id,
			userId: staffUser.id,
			role: input.role,
			allBranches: input.allBranches,
			createdAt: new Date(),
		};
		await db.insert(restaurantMembers).values(membership);
		if (branchIds.length)
			await db.insert(restaurantMemberBranches).values(
				branchIds.map((restaurantId) => ({
					id: ulid(),
					memberId: membership.id,
					restaurantId,
				})),
			);
		if (input.role === 'cashier') {
			await db.delete(sessions).where(eq(sessions.userId, staffUser.id));
		}
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'staff.created',
			entityType: 'staff',
			entityId: membership.id,
			metadata: {
				userId: staffUser.id,
				role: input.role,
				allBranches: input.allBranches,
				branchIds,
			},
			headers: context.headers,
		});
		return {
			...membership,
			invitedBy: user.id,
			posPin: generatedPin,
		};
	});

export const updateStaff = procedure
	.input(
		z.object({
			id: z.string().min(1),
			name: z.string().trim().min(2).max(100),
			pin: z
				.string()
				.regex(/^\d{4,8}$/, 'PIN must contain between 4 and 8 digits')
				.optional()
				.or(z.literal(''))
				.default(''),
			role: z.enum(staffRoles),
			allBranches: z.boolean(),
			branchIds: z.array(z.string().min(1)),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business, branches, user } = await requirePermission(
			context.headers,
			'staff',
		);
		const member = await db.query.restaurantMembers.findFirst({
			where: and(
				eq(restaurantMembers.id, input.id),
				eq(restaurantMembers.restaurantId, business.id),
			),
		});
		if (!member)
			throw new ORPCError('NOT_FOUND', {
				message: 'Staff member not found',
			});
		if (member.role === 'super_admin' || input.role === 'super_admin')
			throw new ORPCError('BAD_REQUEST', {
				message: 'The super admin role cannot be reassigned',
			});
		if (member.role === 'cashier' && input.role !== 'cashier')
			throw new ORPCError('BAD_REQUEST', {
				message: 'Cashier roles cannot be changed',
			});
		if (member.role !== 'cashier' && input.role === 'cashier')
			throw new ORPCError('BAD_REQUEST', {
				message: 'Create a separate cashier account instead',
			});
		const memberUser = await db.query.users.findFirst({
			where: eq(users.id, member.userId),
		});
		const generatedPin = input.pin || memberUser?.posPin || generatePosPin();
		const branchIds = resolvedStaffBranchIds(
			input.allBranches,
			input.branchIds,
			branches.map((branch) => branch.id),
		);
		const openRegisters = await db
			.select({
				id: posRegisterSessions.id,
				restaurantId: posRegisterSessions.restaurantId,
			})
			.from(posRegisterSessions)
			.where(
				and(
					eq(posRegisterSessions.openedById, member.userId),
					eq(posRegisterSessions.status, 'open'),
				),
			);
		const inaccessibleOpenRegister = input.allBranches
			? null
			: openRegisters.find(
					(register) => !branchIds.includes(register.restaurantId),
				);
		if (inaccessibleOpenRegister)
			throw new ORPCError('CONFLICT', {
				message:
					'Close this staff member’s open register before removing their location access',
			});
		await db
			.update(restaurantMembers)
			.set({
				role: input.role,
				allBranches: input.allBranches,
			})
			.where(eq(restaurantMembers.id, member.id));
		await db
			.update(users)
			.set({
				name: input.name,
				posPin: generatedPin,
				posPinChangedAt:
					generatedPin !== memberUser?.posPin
						? new Date()
						: memberUser?.posPinChangedAt,
			})
			.where(eq(users.id, member.userId));
		await db
			.delete(restaurantMemberBranches)
			.where(eq(restaurantMemberBranches.memberId, member.id));
		if (branchIds.length)
			await db.insert(restaurantMemberBranches).values(
				branchIds.map((restaurantId) => ({
					id: ulid(),
					memberId: member.id,
					restaurantId,
				})),
			);
		await revokePosActorSessions(member.userId);
		if (input.role === 'cashier') {
			await db.delete(sessions).where(eq(sessions.userId, member.userId));
		}
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'staff.updated',
			entityType: 'staff',
			entityId: member.id,
			metadata: {
				userId: member.userId,
				previousRole: member.role,
				role: input.role,
				allBranches: input.allBranches,
				branchIds,
				pinChanged: generatedPin !== memberUser?.posPin,
			},
			headers: context.headers,
		});
		return { id: member.id, posPin: generatedPin };
	});

export const regenerateStaffPosPin = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business, user } = await requirePermission(
			context.headers,
			'staff',
		);
		const member = await db.query.restaurantMembers.findFirst({
			where: and(
				eq(restaurantMembers.id, input.id),
				eq(restaurantMembers.restaurantId, business.id),
			),
		});
		if (!member) throw new Error('Staff member not found');
		const generated = generatePosPin();
		await db
			.update(users)
			.set({
				posPin: generated,
				posPinChangedAt: new Date(),
			})
			.where(eq(users.id, member.userId));
		await revokePosActorSessions(member.userId);
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'staff.pos_pin_regenerated',
			entityType: 'staff',
			entityId: member.id,
			metadata: { userId: member.userId },
			headers: context.headers,
		});
		return {
			pin: generated,
			generatedAt: new Date(),
		};
	});

export const deleteStaff = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business, user } = await requirePermission(
			context.headers,
			'staff',
		);
		const member = await db.query.restaurantMembers.findFirst({
			where: and(
				eq(restaurantMembers.id, input.id),
				eq(restaurantMembers.restaurantId, business.id),
			),
		});
		if (!member)
			throw new ORPCError('NOT_FOUND', {
				message: 'Staff member not found',
			});
		if (member.userId === user.id || member.role === 'super_admin')
			throw new ORPCError('BAD_REQUEST', {
				message: 'The super admin cannot be removed',
			});
		const openRegister = await db.query.posRegisterSessions.findFirst({
			where: and(
				eq(posRegisterSessions.openedById, member.userId),
				eq(posRegisterSessions.status, 'open'),
			),
		});
		if (openRegister)
			throw new ORPCError('CONFLICT', {
				message:
					'Close this staff member’s open register before deleting their account',
			});
		await revokePosActorSessions(member.userId);
		if (member.role === 'cashier')
			await db.delete(sessions).where(eq(sessions.userId, member.userId));
		await db
			.delete(restaurantMembers)
			.where(eq(restaurantMembers.id, member.id));
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'staff.deleted',
			entityType: 'staff',
			entityId: member.id,
			metadata: { userId: member.userId, role: member.role },
			headers: context.headers,
		});
		return { id: member.id };
	});

const apiKeyInput = z.object({
	name: z.string().trim().min(2).max(80),
	expiresIn: z
		.number()
		.int()
		.min(3600)
		.max(60 * 60 * 24 * 365),
	access: z.object({
		items: apiAccessSchema,
		categories: apiAccessSchema,
		discounts: apiAccessSchema,
		customers: apiAccessSchema,
		restaurant: apiAccessSchema,
		branches: apiAccessSchema,
	}),
	restaurantIds: z.array(z.string().min(1)).min(1).optional(),
});

type RestaurantApiKeyMetadata = {
	restaurantId?: unknown;
	restaurantIds?: unknown;
};

function readRestaurantApiKeyMetadata(rawMetadata: unknown) {
	try {
		return typeof rawMetadata === 'string'
			? (JSON.parse(rawMetadata) as RestaurantApiKeyMetadata)
			: (rawMetadata as RestaurantApiKeyMetadata | null);
	} catch {
		return null;
	}
}

function parseRestaurantApiKeyMetadata(rawMetadata: unknown) {
	const metadata = readRestaurantApiKeyMetadata(rawMetadata);
	const candidates = Array.isArray(metadata?.restaurantIds)
		? metadata.restaurantIds
		: [metadata?.restaurantId];
	return candidates.filter(
		(value): value is string => typeof value === 'string' && value.length > 0,
	);
}

function apiKeyBelongsToBusiness(rawMetadata: unknown, businessId: string) {
	const metadata = readRestaurantApiKeyMetadata(rawMetadata);
	return (
		metadata?.restaurantId === businessId ||
		parseRestaurantApiKeyMetadata(metadata).includes(businessId)
	);
}

function resolveApiKeyRestaurantIds(
	requestedIds: string[] | undefined,
	accessibleIds: string[],
) {
	const restaurantIds = [...new Set(requestedIds ?? accessibleIds)];
	const accessibleIdSet = new Set(accessibleIds);
	if (
		!restaurantIds.length ||
		restaurantIds.some((id) => !accessibleIdSet.has(id))
	)
		throw new ORPCError('BAD_REQUEST', {
			message: 'Select one or more locations you can access',
		});
	return restaurantIds;
}

export const listApiKeys = procedure
	.input(
		cursorListInput.extend({
			status: z.enum(['all', 'active', 'inactive']).default('all'),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'staff');
		const result = await auth.api.listApiKeys({
			headers: context.headers,
			query: {
				configId: 'restaurant-api',
				limit: 100,
				sortBy: 'createdAt',
				sortDirection: 'desc',
			},
		});
		const search = input.search.toLowerCase();
		const filtered = result.apiKeys.filter((key) => {
			if (!apiKeyBelongsToBusiness(key.metadata, business.id)) return false;
			if (input.status === 'active' && !key.enabled) return false;
			if (input.status === 'inactive' && key.enabled) return false;
			return !search || (key.name ?? '').toLowerCase().includes(search);
		});
		const cursorIndex = input.cursor
			? filtered.findIndex((key) => key.id === input.cursor)
			: -1;
		const rows = filtered.slice(
			cursorIndex >= 0 ? cursorIndex + 1 : 0,
			(cursorIndex >= 0 ? cursorIndex + 1 : 0) + input.limit + 1,
		);
		return toCursorPage(rows, input.limit, filtered.length, (key) => key.id);
	});

export const createApiKey = procedure
	.input(apiKeyInput)
	.handler(async ({ context, input }) => {
		const { business, user, branches } = await requirePermission(
			context.headers,
			'staff',
		);
		if (Object.values(input.access).every((access) => access === 'none')) {
			throw new Error('Select at least one API resource');
		}
		const restaurantIds = resolveApiKeyRestaurantIds(
			input.restaurantIds,
			branches.map((branch) => branch.id),
		);
		const result = await auth.api.createApiKey({
			body: {
				configId: 'restaurant-api',
				name: input.name,
				expiresIn: input.expiresIn,
				userId: user.id,
				prefix: 'jiko_',
				metadata: { restaurantId: business.id, restaurantIds },
				permissions: apiPermissions(input.access),
				rateLimitEnabled: true,
				rateLimitTimeWindow: 60_000,
				rateLimitMax: 120,
			},
		});
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'api_key.created',
			entityType: 'api_key',
			entityId: result.id,
			metadata: {
				name: input.name,
				expiresIn: input.expiresIn,
				access: input.access,
			},
			headers: context.headers,
		});
		return result;
	});

export const updateApiKey = procedure
	.input(apiKeyInput.extend({ id: z.string().min(1), enabled: z.boolean() }))
	.handler(async ({ context, input }) => {
		const { business, user, branches } = await requirePermission(
			context.headers,
			'staff',
		);
		const keys = await auth.api.listApiKeys({
			headers: context.headers,
			query: { configId: 'restaurant-api', limit: 100 },
		});
		const key = keys.apiKeys.find(
			(row) =>
				row.id === input.id &&
				apiKeyBelongsToBusiness(row.metadata, business.id),
		);
		if (!key) throw new Error('API key not found');
		const restaurantIds = input.restaurantIds
			? resolveApiKeyRestaurantIds(
					input.restaurantIds,
					branches.map((branch) => branch.id),
				)
			: undefined;
		const result = await auth.api.updateApiKey({
			body: {
				configId: 'restaurant-api',
				keyId: key.id,
				userId: user.id,
				name: input.name,
				enabled: input.enabled,
				expiresIn: input.expiresIn,
				permissions: apiPermissions(input.access),
				...(restaurantIds
					? {
							metadata: {
								restaurantId: business.id,
								restaurantIds,
							},
						}
					: {}),
			},
		});
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'api_key.updated',
			entityType: 'api_key',
			entityId: key.id,
			metadata: {
				name: input.name,
				enabled: input.enabled,
				expiresIn: input.expiresIn,
				access: input.access,
			},
			headers: context.headers,
		});
		return result;
	});

export const deleteApiKey = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business, user } = await requirePermission(
			context.headers,
			'staff',
		);
		const keys = await auth.api.listApiKeys({
			headers: context.headers,
			query: { configId: 'restaurant-api', limit: 100 },
		});
		const key = keys.apiKeys.find(
			(row) =>
				row.id === input.id &&
				apiKeyBelongsToBusiness(row.metadata, business.id),
		);
		if (!key) throw new Error('API key not found');
		const result = await auth.api.deleteApiKey({
			headers: context.headers,
			body: { configId: 'restaurant-api', keyId: key.id },
		});
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'api_key.deleted',
			entityType: 'api_key',
			entityId: key.id,
			metadata: { name: key.name ?? null },
			headers: context.headers,
		});
		return result;
	});

export const restaurantSettings = procedure.handler(async ({ context }) => {
	const {
		business,
		allBranches,
		branches,
		primaryBranch,
		activeBranch,
		membership,
		permissions,
	} = await requirePermission(context.headers, 'settings');
	return {
		restaurant: {
			...business,
			defaultCurrency: business.currency,
			trackInventoryByDefault: business.trackInventory,
		},
		branches,
		managedBranches: allBranches,
		canManageAllBranches: !membership || membership.allBranches,
		primaryBranch,
		activeBranch,
		permissions,
	};
});

export const loyaltySettings = procedure.handler(async ({ context }) => {
	const { business } = await requirePermission(context.headers, 'settings');
	return {
		enabled: business.loyaltyEnabled,
		pointsPerOrder: business.loyaltyPointsPerOrder,
		redemptionEnabled: business.loyaltyRedemptionEnabled,
		redemptionThreshold: business.loyaltyRedemptionThreshold,
		rewardCredit: business.loyaltyRewardCredit / 100,
	};
});

const paymentMethodSettingsInput = z.object({
	provider: z.enum(builtInPaymentProviderIds),
	enabled: z.boolean(),
	accounts: z
		.array(
			z.object({
				id: z.string().min(1).nullable(),
				label: z.string().trim().min(1).max(60),
				type: z.enum(['personal', 'merchant']),
				identifier: z.string().trim().min(1).max(40),
				enabled: z.boolean(),
			}),
		)
		.max(50),
	inherit: z.boolean().default(false),
});

function paymentSettingsBranch<
	T extends {
		id: string;
	},
>(branches: T[], activeBranch: T, branchId?: string) {
	const branch = branchId
		? branches.find((candidate) => candidate.id === branchId)
		: activeBranch;
	if (!branch)
		throw new ORPCError('NOT_FOUND', {
			message: 'Branch not found or is not assigned to your account',
		});
	return branch;
}

export const paymentSettings = procedure
	.input(z.object({ branchId: z.string().min(1).optional() }))
	.handler(async ({ context, input }) => {
		const { business, branches, activeBranch } = await requirePermission(
			context.headers,
			'settings',
		);
		const branch = paymentSettingsBranch(
			branches,
			activeBranch,
			input.branchId,
		);
		const methods = await effectivePaymentMethods(business.id, branch.id);
		return {
			branch: {
				id: branch.id,
				name: branch.name,
				isPrimary: branch.isPrimary,
			},
			branches: branches.map(({ id, name, isPrimary }) => ({
				id,
				name,
				isPrimary,
			})),
			methods: methods.map((method) => {
				const provider = z
					.enum(builtInPaymentProviderIds)
					.parse(method.configuration.provider);
				return {
					provider,
					label:
						paymentGatewayRegistry.get(method.configuration.provider)?.label ??
						method.configuration.provider,
					kind:
						paymentGatewayRegistry.get(method.configuration.provider)?.kind ??
						'counter',
					enabled: method.configuration.enabled,
					accounts: method.accounts.map((account) => ({
						id: account.id,
						label: account.label,
						type: z
							.enum(['personal', 'merchant'])
							.parse(account.configuration.type),
						identifier: account.configuration.identifier,
						enabled: account.enabled,
					})),
					inherited: method.inherited,
				};
			}),
		};
	});

export const updatePaymentSettings = procedure
	.input(
		z.object({
			branchId: z.string().min(1),
			methods: z
				.array(paymentMethodSettingsInput)
				.length(builtInPaymentProviderIds.length),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business, branches, activeBranch, user } = await requirePermission(
			context.headers,
			'settings',
		);
		const branch = paymentSettingsBranch(
			branches,
			activeBranch,
			input.branchId,
		);
		const providers = new Set(input.methods.map((method) => method.provider));
		if (providers.size !== builtInPaymentProviderIds.length)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Each payment method must be configured exactly once',
			});
		const existingMethods = await db
			.select()
			.from(restaurantPaymentMethods)
			.where(eq(restaurantPaymentMethods.restaurantId, branch.id));
		const existingAccounts = existingMethods.length
			? await db
					.select()
					.from(restaurantPaymentAccounts)
					.where(
						and(
							eq(restaurantPaymentAccounts.restaurantId, branch.id),
							inArray(
								restaurantPaymentAccounts.paymentMethodId,
								existingMethods.map((method) => method.id),
							),
						),
					)
			: [];

		// Validate and resolve every provider before issuing the first write so an
		// invalid later provider cannot leave an earlier provider half-saved.
		const preparedMethods = input.methods.map((method, sortOrder) => {
			const inherited = method.inherit && branch.id !== business.id;
			const existingMethod = existingMethods.find(
				(candidate) => candidate.provider === method.provider,
			);
			if (inherited)
				return {
					...method,
					sortOrder,
					inherited,
					wallet: false,
					paymentMethodId: existingMethod?.id ?? null,
					accounts: [],
					existingMethod,
				};
			const wallet =
				method.provider === 'evc_plus' || method.provider === 'edahab';
			if (!wallet && method.accounts.length)
				throw new ORPCError('BAD_REQUEST', {
					message: 'This payment method does not use receiving accounts',
				});
			const enabledAccounts = method.accounts.filter(
				(account) => account.enabled,
			);
			if (wallet && method.enabled && !enabledAccounts.length)
				throw new ORPCError('BAD_REQUEST', {
					message: `Add at least one enabled ${
						paymentGatewayRegistry.get(method.provider)?.label ??
						method.provider
					} account`,
				});
			const accountKeys = new Set<string>();
			const accountIds = new Set<string>();
			const existingIds = new Set(
				existingAccounts
					.filter((account) => account.paymentMethodId === existingMethod?.id)
					.map((account) => account.id),
			);
			for (const account of method.accounts) {
				if (account.id && accountIds.has(account.id))
					throw new ORPCError('BAD_REQUEST', {
						message: 'The same payment account cannot be submitted twice',
					});
				if (account.id) accountIds.add(account.id);
				if (account.id && !existingIds.has(account.id))
					throw new ORPCError('BAD_REQUEST', {
						message: 'One or more payment accounts are unavailable',
					});
				const key = `${account.type}:${account.identifier.replace(/[\s()-]/g, '')}`;
				if (accountKeys.has(key))
					throw new ORPCError('BAD_REQUEST', {
						message: 'The same receiving account cannot be added twice',
					});
				accountKeys.add(key);
				const issues = paymentGatewayRegistry.validate({
					provider: method.provider,
					enabled: true,
					account: {
						id: account.id ?? undefined,
						label: account.label,
						type: account.type,
						identifier: account.identifier,
					},
				});
				if (issues.length)
					throw new ORPCError('BAD_REQUEST', {
						message:
							issues[0]?.message ?? 'Invalid payment account configuration',
						data: { issues },
					});
			}
			const configuration = {
				provider: method.provider,
				enabled: method.enabled,
			};
			const methodIssues = wallet
				? []
				: paymentGatewayRegistry.validate(configuration);
			if (methodIssues.length)
				throw new ORPCError('BAD_REQUEST', {
					message: methodIssues[0]?.message ?? 'Invalid payment configuration',
					data: { issues: methodIssues },
				});
			return {
				...method,
				sortOrder,
				inherited,
				wallet,
				paymentMethodId: existingMethod?.id ?? ulid(),
				accounts: method.accounts.map((account, accountSortOrder) => ({
					...account,
					resolvedId: account.id ?? ulid(),
					accountSortOrder,
				})),
				existingMethod,
			};
		});
		type DatabaseBatchItem = Parameters<typeof db.batch>[0][number];
		const writes: DatabaseBatchItem[] = [];
		for (const method of preparedMethods) {
			if (method.inherited) {
				writes.push(
					db
						.delete(restaurantPaymentMethods)
						.where(
							and(
								eq(restaurantPaymentMethods.restaurantId, branch.id),
								eq(restaurantPaymentMethods.provider, method.provider),
							),
						),
				);
				continue;
			}
			if (!method.paymentMethodId)
				throw new ORPCError('INTERNAL_SERVER_ERROR', {
					message: 'Unable to resolve payment method',
				});
			const methodWrite = method.existingMethod
				? db
						.update(restaurantPaymentMethods)
						.set({
							enabled: method.enabled,
							configuration: {},
							sortOrder: method.sortOrder,
							updatedAt: new Date(),
						})
						.where(
							and(
								eq(restaurantPaymentMethods.id, method.paymentMethodId),
								eq(restaurantPaymentMethods.restaurantId, branch.id),
								eq(restaurantPaymentMethods.provider, method.provider),
							),
						)
				: db.insert(restaurantPaymentMethods).values({
						id: method.paymentMethodId,
						restaurantId: branch.id,
						provider: method.provider,
						enabled: method.enabled,
						configuration: {},
						sortOrder: method.sortOrder,
					});
			const retainedIds = method.accounts.map((account) => account.resolvedId);
			writes.push(
				methodWrite,
				...method.accounts.map((account) =>
					account.id
						? db
								.update(restaurantPaymentAccounts)
								.set({
									label: account.label,
									configuration: {
										type: account.type,
										identifier: account.identifier,
									},
									enabled: account.enabled,
									sortOrder: account.accountSortOrder,
									updatedAt: new Date(),
								})
								.where(
									and(
										eq(restaurantPaymentAccounts.id, account.resolvedId),
										eq(
											restaurantPaymentAccounts.paymentMethodId,
											method.paymentMethodId,
										),
										eq(restaurantPaymentAccounts.restaurantId, branch.id),
									),
								)
						: db.insert(restaurantPaymentAccounts).values({
								id: account.resolvedId,
								paymentMethodId: method.paymentMethodId,
								restaurantId: branch.id,
								label: account.label,
								configuration: {
									type: account.type,
									identifier: account.identifier,
								},
								enabled: account.enabled,
								sortOrder: account.accountSortOrder,
							}),
				),
				db
					.delete(restaurantPaymentAccounts)
					.where(
						and(
							eq(
								restaurantPaymentAccounts.paymentMethodId,
								method.paymentMethodId,
							),
							eq(restaurantPaymentAccounts.restaurantId, branch.id),
							retainedIds.length
								? notInArray(restaurantPaymentAccounts.id, retainedIds)
								: undefined,
						),
					),
			);
		}
		const [firstWrite, ...remainingWrites] = writes;
		if (!firstWrite)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Add at least one payment method',
			});
		await db.batch([firstWrite, ...remainingWrites]);
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			branchId: branch.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'payment_settings.updated',
			entityType: 'restaurant',
			entityId: branch.id,
			metadata: {
				methods: input.methods.map((method) => ({
					provider: method.provider,
					enabled: method.enabled,
					inherited: method.inherit && branch.id !== business.id,
					accountCount: method.accounts.length,
					enabledAccountCount: method.accounts.filter(
						(account) => account.enabled,
					).length,
				})),
			},
			headers: context.headers,
		});
		return { id: branch.id };
	});

export const updateLoyaltySettings = procedure
	.input(
		z.object({
			enabled: z.boolean(),
			pointsPerOrder: z.number().int().min(0).max(100000),
			redemptionEnabled: z.boolean(),
			redemptionThreshold: z.number().int().min(1).max(1000000),
			rewardCredit: z.number().min(0).max(100000),
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		assertBusinessWideSettingsAccess(workspace);
		const { business, user } = workspace;
		await db
			.update(restaurants)
			.set({
				loyaltyEnabled: input.enabled,
				loyaltyPointsPerOrder: input.pointsPerOrder,
				loyaltyRedemptionEnabled: input.redemptionEnabled,
				loyaltyRedemptionThreshold: input.redemptionThreshold,
				loyaltyRewardCredit: toMinorUnits(input.rewardCredit),
			})
			.where(
				and(
					isNull(restaurants.disabledAt),
					or(
						eq(restaurants.id, business.id),
						eq(restaurants.parentRestaurantId, business.id),
					),
				),
			);
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'loyalty_settings.updated',
			entityType: 'restaurant',
			entityId: business.id,
			metadata: {
				enabled: input.enabled,
				pointsPerOrder: input.pointsPerOrder,
				redemptionEnabled: input.redemptionEnabled,
				redemptionThreshold: input.redemptionThreshold,
				rewardCredit: toMinorUnits(input.rewardCredit),
			},
			headers: context.headers,
		});
		return { id: business.id };
	});

export const listBranches = procedure
	.input(
		cursorListInput.extend({
			inventory: z.enum(['all', 'tracked', 'untracked']).default('all'),
		}),
	)
	.handler(async ({ context, input }) => {
		const { allBranches } = await requirePermission(
			context.headers,
			'settings',
		);
		const baseConditions = [
			inArray(
				restaurants.id,
				allBranches.map((branch) => branch.id),
			),
		];
		if (input.search)
			baseConditions.push(
				sql`(lower(${restaurants.name}) like ${contains(input.search)} or lower(${restaurants.address}) like ${contains(input.search)} or lower(${restaurants.phone}) like ${contains(input.search)})`,
			);
		if (input.inventory === 'tracked')
			baseConditions.push(eq(restaurants.trackInventory, true));
		if (input.inventory === 'untracked')
			baseConditions.push(eq(restaurants.trackInventory, false));
		const pageConditions = [...baseConditions];
		if (input.cursor) pageConditions.push(lt(restaurants.id, input.cursor));
		const [rows, totalRows] = await Promise.all([
			db
				.select()
				.from(restaurants)
				.where(and(...pageConditions))
				.orderBy(desc(restaurants.id))
				.limit(input.limit + 1),
			db
				.select({ value: count() })
				.from(restaurants)
				.where(and(...baseConditions)),
		]);
		return toCursorPage(
			rows,
			input.limit,
			totalRows[0]?.value ?? 0,
			(branch) => branch.id,
		);
	});

export const updateRestaurant = procedure
	.input(
		z.object({
			name: z.string(),
			description: localizedTextInput(4000, { englishRequired: false }),
			logoUrl: z.string(),
			coverUrl: z.string(),
			website: z.string(),
			timeZone: timeZoneSchema,
			taxRate: z.number().min(0).max(100),
			receiptHeader: z.string().max(500),
			receiptFooter: z.string().max(500),
			trackInventoryByDefault: z.boolean(),
			posCashCountingEnabled: z.boolean(),
			storefrontStyle: storefrontStyleSchema,
			storefrontBrandColor: storefrontColorSchema,
			storefrontAccentColor: storefrontColorSchema,
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		assertBusinessWideSettingsAccess(workspace);
		const { business, user } = workspace;
		const result = z
			.object({
				name: z
					.string()
					.trim()
					.min(2, 'Restaurant name must contain at least 2 characters')
					.max(80, 'Restaurant name cannot exceed 80 characters'),
				description: localizedTextInput(4000, { englishRequired: false }),
				logoUrl: z
					.string()
					.trim()
					.refine(
						(value) => !value || value.startsWith('/') || URL.canParse(value),
						'Logo image must be a valid uploaded path or URL',
					),
				coverUrl: z
					.string()
					.trim()
					.refine(
						(value) => !value || value.startsWith('/') || URL.canParse(value),
						'Cover image must be a valid uploaded path or URL',
					),
				website: z
					.string()
					.trim()
					.refine(
						(value) => !value || URL.canParse(value),
						'Website must be a complete URL, for example https://restaurant.com',
					),
				timeZone: timeZoneSchema,
				taxRate: z
					.number()
					.min(0, 'Tax rate cannot be negative')
					.max(100, 'Tax rate cannot exceed 100%'),
				receiptHeader: z
					.string()
					.trim()
					.max(500, 'Receipt header cannot exceed 500 characters'),
				receiptFooter: z
					.string()
					.trim()
					.max(500, 'Receipt footer cannot exceed 500 characters'),
				trackInventoryByDefault: z.boolean(),
				posCashCountingEnabled: z.boolean(),
				storefrontStyle: storefrontStyleSchema,
				storefrontBrandColor: storefrontColorSchema,
				storefrontAccentColor: storefrontColorSchema,
			})
			.safeParse(input);
		if (!result.success) {
			throw new Error(
				result.error.issues
					.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
					.join('\n'),
			);
		}
		const values = result.data;
		await db.batch([
			db
				.update(restaurants)
				.set({
					name: values.name,
					description: values.description,
					logoUrl: values.logoUrl || null,
					coverUrl: values.coverUrl || null,
					website: values.website,
					timeZone: values.timeZone,
					currency: 'USD',
					taxRate: Math.round(values.taxRate * 100),
					receiptHeader: values.receiptHeader,
					receiptFooter: values.receiptFooter,
					trackInventory: values.trackInventoryByDefault,
					posCashCountingEnabled: values.posCashCountingEnabled,
					storefrontStyle: values.storefrontStyle,
					storefrontBrandColor: values.storefrontBrandColor,
					storefrontAccentColor: values.storefrontAccentColor,
				})
				.where(eq(restaurants.id, business.id)),
			// Cash counting is restaurant-wide. Other branch identity and stock
			// choices stay untouched.
			db
				.update(restaurants)
				.set({ posCashCountingEnabled: values.posCashCountingEnabled })
				.where(
					and(
						eq(restaurants.parentRestaurantId, business.id),
						isNull(restaurants.disabledAt),
					),
				),
		]);
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'restaurant_settings.updated',
			entityType: 'restaurant',
			entityId: business.id,
			metadata: {
				taxRate: Math.round(values.taxRate * 100),
				timeZone: values.timeZone,
				trackInventoryByDefault: values.trackInventoryByDefault,
				posCashCountingEnabled: values.posCashCountingEnabled,
				storefrontStyle: values.storefrontStyle,
				storefrontBrandColor: values.storefrontBrandColor,
				storefrontAccentColor: values.storefrontAccentColor,
				identityFieldsUpdated: true,
			},
			headers: context.headers,
		});
		return { id: business.id };
	});

export const createBranch = procedure
	.input(
		z.object({
			name: z.string().trim().min(2).max(80),
			address: z.string().max(160),
			phone: z.string().max(40),
			trackInventory: z.boolean(),
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		assertBusinessWideSettingsAccess(workspace);
		const { user, business, branches } = workspace;
		const row = {
			id: ulid(),
			ownerId: user.id,
			parentRestaurantId: business.id,
			name: input.name,
			slug: await uniqueSlug(input.name, async (slug) =>
				Boolean(
					await db.query.restaurants.findFirst({
						where: eq(restaurants.slug, slug),
					}),
				),
			),
			address: input.address,
			phone: input.phone,
			trackInventory: input.trackInventory,
			openingHours: business.openingHours,
			useSharedOpeningHours: business.useSharedOpeningHours,
			isPrimary: branches.length === 0,
		};
		await db.insert(restaurants).values(row);
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			branchId: row.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'branch.created',
			entityType: 'branch',
			entityId: row.id,
			metadata: { trackInventory: row.trackInventory },
			headers: context.headers,
		});
		return row;
	});

export const updateBranch = procedure
	.input(
		z.object({
			id: z.string(),
			name: z.string().trim().min(2).max(80),
			address: z.string().max(160),
			phone: z.string().max(40),
			trackInventory: z.boolean(),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business, branches, user } = await requirePermission(
			context.headers,
			'settings',
		);
		const branch = branches.find((candidate) => candidate.id === input.id);
		if (!branch) throw new Error('Branch not found');
		await db
			.update(restaurants)
			.set(input)
			.where(eq(restaurants.id, branch.id));
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			branchId: branch.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'branch.updated',
			entityType: 'branch',
			entityId: branch.id,
			metadata: { trackInventory: input.trackInventory },
			headers: context.headers,
		});
		return { id: branch.id };
	});

export const setPrimaryBranch = procedure
	.input(z.object({ id: z.string() }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		assertBusinessWideSettingsAccess(workspace);
		const { business, branches, user } = workspace;
		const branch = branches.find((candidate) => candidate.id === input.id);
		if (!branch) throw new Error('Branch not found');
		await db.batch([
			db
				.update(restaurants)
				.set({ isPrimary: false })
				.where(
					and(
						isNull(restaurants.disabledAt),
						or(
							eq(restaurants.id, business.id),
							eq(restaurants.parentRestaurantId, business.id),
						),
					),
				),
			db
				.update(restaurants)
				.set({ isPrimary: true })
				.where(eq(restaurants.id, branch.id)),
		]);
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			branchId: branch.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'branch.primary_changed',
			entityType: 'branch',
			entityId: branch.id,
			headers: context.headers,
		});
		return { id: branch.id };
	});

export const disableBranch = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		assertBusinessWideSettingsAccess(workspace);
		const { allBranches, branches, business, user } = workspace;
		const branch = allBranches.find((candidate) => candidate.id === input.id);
		if (!branch || branch.parentRestaurantId !== business.id)
			throw new ORPCError('BAD_REQUEST', {
				message: 'The root restaurant location cannot be disabled',
			});
		if (branch.disabledAt)
			throw new ORPCError('CONFLICT', {
				message: 'This branch is already disabled',
			});
		const replacement = branch.isPrimary
			? branches.find((candidate) => candidate.id !== branch.id)
			: null;
		if (branch.isPrimary && !replacement)
			throw new ORPCError('CONFLICT', {
				message: 'Make another branch available before disabling this one',
			});
		const disabledAt = new Date();
		type DatabaseBatchItem = Parameters<typeof db.batch>[0][number];
		const writes: DatabaseBatchItem[] = [
			db
				.update(restaurants)
				.set({ disabledAt, isPrimary: false })
				.where(
					and(eq(restaurants.id, branch.id), isNull(restaurants.disabledAt)),
				),
		];
		if (replacement)
			writes.push(
				db
					.update(restaurants)
					.set({ isPrimary: true })
					.where(eq(restaurants.id, replacement.id)),
			);
		const [firstWrite, ...remainingWrites] = writes;
		if (!firstWrite) throw new Error('Unable to disable branch');
		await db.batch([firstWrite, ...remainingWrites]);
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			branchId: branch.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'branch.disabled',
			entityType: 'branch',
			entityId: branch.id,
			metadata: { replacementPrimaryBranchId: replacement?.id ?? null },
			headers: context.headers,
		});
		return { id: branch.id, disabledAt };
	});

export const enableBranch = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		assertBusinessWideSettingsAccess(workspace);
		const { allBranches, business, user } = workspace;
		const branch = allBranches.find((candidate) => candidate.id === input.id);
		if (!branch || branch.parentRestaurantId !== business.id)
			throw new ORPCError('BAD_REQUEST', { message: 'Branch not found' });
		if (!branch.disabledAt)
			throw new ORPCError('CONFLICT', {
				message: 'This branch is already enabled',
			});
		await db
			.update(restaurants)
			.set({ disabledAt: null })
			.where(eq(restaurants.id, branch.id));
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			branchId: branch.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'branch.enabled',
			entityType: 'branch',
			entityId: branch.id,
			headers: context.headers,
		});
		return { id: branch.id };
	});

export const deleteBranch = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		assertBusinessWideSettingsAccess(workspace);
		const { allBranches, business, user } = workspace;
		const branch = allBranches.find((candidate) => candidate.id === input.id);
		if (!branch || branch.parentRestaurantId !== business.id)
			throw new ORPCError('BAD_REQUEST', {
				message: 'The root restaurant location cannot be deleted',
			});
		if (branch.isPrimary)
			throw new ORPCError('CONFLICT', {
				message: 'Choose another primary branch before deleting this one',
			});
		await deleteBranchAndOperationalData(branch.id, business.id);
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'branch.deleted',
			entityType: 'branch',
			entityId: branch.id,
			metadata: { branchName: branch.name },
			headers: context.headers,
		});
		return { id: branch.id };
	});

export const setActiveBranch = procedure
	.input(z.object({ branchId: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requireWorkspace(context.headers);
		const branch = workspace.branches.find(
			(candidate) => candidate.id === input.branchId,
		);
		if (!branch)
			throw new ORPCError('FORBIDDEN', {
				message: 'You do not have access to this location',
			});
		await db
			.update(users)
			.set({ lastAccessBranchId: branch.id })
			.where(eq(users.id, workspace.authenticatedUser.id));
		return {
			branch: {
				id: branch.id,
				name: branch.name,
				slug: branch.slug,
				isPrimary: branch.isPrimary,
			},
		};
	});

export const updateOpeningHours = procedure
	.input(
		z.object({
			branchId: z.string().min(1),
			useSharedOpeningHours: z.boolean(),
			openingHours: openingHoursSchema,
			timeFormat: timeFormatSchema,
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		const { business, branches, user } = workspace;
		const branch = branches.find(
			(candidate) => candidate.id === input.branchId,
		);
		if (!branch) throw new Error('Branch not found');
		if (input.useSharedOpeningHours) {
			assertBusinessWideSettingsAccess(workspace);
			await db
				.update(restaurants)
				.set({
					openingHours: input.openingHours,
					useSharedOpeningHours: true,
				})
				.where(
					and(
						isNull(restaurants.disabledAt),
						or(
							eq(restaurants.id, business.id),
							eq(restaurants.parentRestaurantId, business.id),
						),
					),
				);
		} else {
			await db
				.update(restaurants)
				.set({
					openingHours: input.openingHours,
					useSharedOpeningHours: false,
				})
				.where(eq(restaurants.id, branch.id));
		}
		await db
			.update(restaurants)
			.set({
				timeFormat: input.timeFormat,
			})
			.where(eq(restaurants.id, business.id));
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			branchId: branch.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'branch.opening_hours_updated',
			entityType: 'branch',
			entityId: branch.id,
			metadata: {
				sharedAcrossLocations: input.useSharedOpeningHours,
				timeFormat: input.timeFormat,
			},
			headers: context.headers,
		});
		return {
			branchId: branch.id,
			useSharedOpeningHours: input.useSharedOpeningHours,
			openingHours: input.openingHours,
			timeFormat: input.timeFormat,
		};
	});

export const adminRouter = {
	setupRestaurant,
	overview,
	inventory,
	listItemCategoryFilters,
	listItems,
	listCategories,
	createCategory,
	updateCategory,
	deleteCategory,
	createItem,
	updateItem,
	deleteItem,
	createVariantGroup,
	updateVariantGroup,
	deleteVariantGroup,
	createVariant,
	updateVariant,
	deleteVariant,
	toggleItem,
	adjustVariantStock,
	listDiscounts,
	getDiscount,
	createDiscount,
	updateDiscount,
	deleteDiscount,
	toggleDiscount,
	listCustomers,
	getCustomer,
	createCustomer,
	updateCustomer,
	deleteCustomer,
	setCustomerStatus,
	getCustomerBalanceHistory,
	adjustCustomerBalance,
	profile,
	updateProfile,
	regenerateMyPosPin,
	updateMyPosPin,
	listStaff,
	getStaff,
	createStaff,
	updateStaff,
	regenerateStaffPosPin,
	deleteStaff,
	listApiKeys,
	createApiKey,
	updateApiKey,
	deleteApiKey,
	restaurantSettings,
	paymentSettings,
	updatePaymentSettings,
	loyaltySettings,
	updateLoyaltySettings,
	listBranches,
	updateRestaurant,
	createBranch,
	updateBranch,
	setPrimaryBranch,
	disableBranch,
	enableBranch,
	deleteBranch,
	setActiveBranch,
	updateOpeningHours,
};
