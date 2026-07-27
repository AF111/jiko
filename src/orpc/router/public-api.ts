import { ORPCError, os } from '@orpc/server';
import { and, asc, eq, exists, inArray, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { ulid } from 'ulidx';
import slugify from '@sindresorhus/slugify';
import { auth } from '#/auth/auth';
import { db } from '#/db';
import {
	categories,
	customers,
	discountBranches,
	discounts,
	itemBranches,
	itemCategories,
	items,
	restaurantMemberBranches,
	restaurantMembers,
	restaurants,
} from '#/db/schema';
import {
	fromMinorUnits,
	inventoryValues,
	permissionsForRole,
	storedDiscountValue,
	toMinorUnits,
} from '#/lib/business-rules';
import { writeAuditLogBestEffort } from '#/lib/audit-log.server';
import { localizedTextInput, localizedTextSchema } from '#/lib/localized-text';
import { storefrontStyleSchema } from '#/lib/storefront-style';

type ApiContext = { headers: Headers };
const api = os.$context<ApiContext>();
type Resource =
	| 'items'
	| 'categories'
	| 'discounts'
	| 'customers'
	| 'restaurant'
	| 'branches';
const idResult = z.object({ id: z.string() });
const itemResult = z.object({
	id: z.string(),
	restaurantId: z.string(),
	categoryId: z.string().nullable(),
	name: localizedTextSchema,
	slug: z.string(),
	description: localizedTextSchema,
	costPrice: z.number(),
	salePrice: z.number(),
	imageUrl: z.string().nullable(),
	badge: z.string().nullable(),
	trackInventory: z.boolean(),
	stock: z.number(),
	onlineOrderingEnabled: z.boolean(),
	isVisible: z.boolean(),
	isOutOfStock: z.boolean(),
	isAvailable: z.boolean(),
	sortOrder: z.number(),
	categoryIds: z.array(z.string()).optional(),
});
const categoryResult = z.object({
	id: z.string(),
	restaurantId: z.string(),
	name: localizedTextSchema,
	code: z.string(),
	slug: z.string(),
	imageUrl: z.string().nullable(),
	sortOrder: z.number(),
});
const discountResult = z.object({
	id: z.string(),
	restaurantId: z.string(),
	name: z.string(),
	code: z.string(),
	type: z.enum(['percentage', 'fixed']),
	value: z.number(),
	allBranches: z.boolean(),
	branchIds: z.array(z.string()),
	isActive: z.boolean(),
	usageCount: z.number(),
	createdAt: z.date(),
});
const customerResult = z.object({
	id: z.string(),
	restaurantId: z.string(),
	name: z.string(),
	email: z.string(),
	phone: z.string(),
	notes: z.string(),
	orderCount: z.number(),
	totalSpentInCents: z.number(),
	createdAt: z.date(),
});
const restaurantResult = z.object({
	id: z.string(),
	ownerId: z.string(),
	parentRestaurantId: z.string().nullable(),
	name: z.string(),
	slug: z.string(),
	description: localizedTextSchema,
	currency: z.string(),
	logoUrl: z.string().nullable(),
	coverUrl: z.string().nullable(),
	website: z.string(),
	address: z.string(),
	phone: z.string(),
	email: z.string(),
	isPrimary: z.boolean(),
	trackInventory: z.boolean(),
	storefrontStyle: storefrontStyleSchema,
	createdAt: z.date(),
	updatedAt: z.date(),
});

async function authorize(
	headers: Headers,
	resource: Resource,
	action: 'read' | 'write',
) {
	const key = headers.get('x-api-key');
	if (!key)
		throw new ORPCError('UNAUTHORIZED', {
			message: 'Missing x-api-key header',
		});
	const verified = await auth.api.verifyApiKey({
		body: {
			configId: 'restaurant-api',
			key,
			permissions: { [resource]: [action] },
		},
	});
	if (!verified.valid || !verified.key)
		throw new ORPCError('UNAUTHORIZED', {
			message: 'Invalid, expired, or insufficiently scoped API key',
		});
	const rawMetadata = verified.key.metadata;
	let metadata: { restaurantId?: string } | null = null;
	try {
		metadata =
			typeof rawMetadata === 'string'
				? (JSON.parse(rawMetadata) as { restaurantId?: string })
				: (rawMetadata as { restaurantId?: string } | null);
	} catch {
		throw new ORPCError('FORBIDDEN', {
			message: 'API key metadata is invalid',
		});
	}
	if (!metadata?.restaurantId)
		throw new ORPCError('FORBIDDEN', {
			message: 'API key is not assigned to a restaurant',
		});
	const restaurant = await db.query.restaurants.findFirst({
		where: and(
			eq(restaurants.id, metadata.restaurantId),
			isNull(restaurants.parentRestaurantId),
		),
	});
	if (!restaurant)
		throw new ORPCError('NOT_FOUND', { message: 'Restaurant not found' });
	const membership = await db.query.restaurantMembers.findFirst({
		where: and(
			eq(restaurantMembers.restaurantId, metadata.restaurantId),
			eq(restaurantMembers.userId, verified.key.referenceId),
		),
	});
	const keyOwnerRole =
		restaurant.ownerId === verified.key.referenceId
			? 'super_admin'
			: membership?.role;
	if (!keyOwnerRole || !permissionsForRole(keyOwnerRole).includes('settings'))
		throw new ORPCError('FORBIDDEN', {
			message: 'API key owner no longer has permission to manage integrations',
		});
	const allBusinessBranches = await db
		.select()
		.from(restaurants)
		.where(
			or(
				eq(restaurants.id, restaurant.id),
				eq(restaurants.parentRestaurantId, restaurant.id),
			),
		);
	let branches = allBusinessBranches;
	if (membership && !membership.allBranches) {
		const assignments = await db
			.select({ restaurantId: restaurantMemberBranches.restaurantId })
			.from(restaurantMemberBranches)
			.where(eq(restaurantMemberBranches.memberId, membership.id));
		const assignedIds = new Set(assignments.map((row) => row.restaurantId));
		branches = allBusinessBranches.filter((branch) =>
			assignedIds.has(branch.id),
		);
		if (!branches.length)
			throw new ORPCError('FORBIDDEN', {
				message: 'API key owner has no assigned locations',
			});
	}
	const primaryBranch =
		branches.find((branch) => branch.isPrimary) ?? branches[0];
	if (!primaryBranch)
		throw new ORPCError('FORBIDDEN', {
			message: 'API key owner has no assigned locations',
		});
	return {
		restaurant,
		branches,
		allBusinessBranches,
		primaryBranch,
		hasAllBranchAccess: branches.length === allBusinessBranches.length,
		actorUserId: verified.key.referenceId,
		apiKeyId: verified.key.id,
	};
}

function assertAllBranchAccess(hasAllBranchAccess: boolean) {
	if (!hasAllBranchAccess)
		throw new ORPCError('FORBIDDEN', {
			message: 'This action requires access to every location',
		});
}

function auditApiMutation(
	context: ApiContext,
	authorization: Awaited<ReturnType<typeof authorize>>,
	input: {
		action: string;
		entityType: string;
		entityId: string;
		branchId?: string | null;
		metadata?: Record<string, unknown>;
	},
) {
	return writeAuditLogBestEffort({
		restaurantId: authorization.restaurant.id,
		branchId:
			'branchId' in input ? input.branchId : authorization.primaryBranch.id,
		actorUserId: authorization.actorUserId,
		actorType: 'api',
		action: input.action,
		entityType: input.entityType,
		entityId: input.entityId,
		metadata: {
			apiKeyId: authorization.apiKeyId,
			...input.metadata,
		},
		headers: context.headers,
	});
}

function catalogItemAccessCondition(branchIds: string[]) {
	return exists(
		db
			.select({ id: itemBranches.id })
			.from(itemBranches)
			.where(
				and(
					eq(itemBranches.itemId, items.id),
					inArray(itemBranches.restaurantId, branchIds),
				),
			),
	);
}

function catalogCategoryAccessCondition(branchIds: string[]) {
	return or(
		inArray(categories.restaurantId, branchIds),
		exists(
			db
				.select({ id: itemCategories.id })
				.from(itemCategories)
				.innerJoin(itemBranches, eq(itemBranches.itemId, itemCategories.itemId))
				.where(
					and(
						eq(itemCategories.categoryId, categories.id),
						inArray(itemBranches.restaurantId, branchIds),
					),
				),
		),
	);
}

async function accessibleCatalogItem(itemId: string, branchIds: string[]) {
	return db.query.items.findFirst({
		where: and(eq(items.id, itemId), catalogItemAccessCondition(branchIds)),
	});
}

async function assertItemAssignmentsAccessible(
	itemId: string,
	accessibleBranchIds: string[],
) {
	const assignments = await db
		.select({ restaurantId: itemBranches.restaurantId })
		.from(itemBranches)
		.where(eq(itemBranches.itemId, itemId));
	const accessible = new Set(accessibleBranchIds);
	if (assignments.some(({ restaurantId }) => !accessible.has(restaurantId)))
		throw new ORPCError('FORBIDDEN', {
			message:
				'This item is assigned to a location outside this API key owner’s access',
		});
}

async function assertCategoryAssignmentsAccessible(
	categoryId: string,
	accessibleBranchIds: string[],
) {
	const assignments = await db
		.select({ restaurantId: itemBranches.restaurantId })
		.from(itemCategories)
		.innerJoin(itemBranches, eq(itemBranches.itemId, itemCategories.itemId))
		.where(eq(itemCategories.categoryId, categoryId));
	const accessible = new Set(accessibleBranchIds);
	if (assignments.some(({ restaurantId }) => !accessible.has(restaurantId)))
		throw new ORPCError('FORBIDDEN', {
			message:
				'This category is used by items outside this API key owner’s location access',
		});
}

async function uniqueItemSlug(
	name: string,
	restaurantId: string,
	currentId?: string,
) {
	const base = slugify(name) || 'item';
	let slug = base;
	let suffix = 2;
	while (
		await db.query.items
			.findFirst({
				where: and(eq(items.restaurantId, restaurantId), eq(items.slug, slug)),
			})
			.then((row) => row && row.id !== currentId)
	)
		slug = `${base}-${suffix++}`;
	return slug;
}

async function validateCategoryIds(categoryIds: string[], branchIds: string[]) {
	if (!categoryIds.length) return;
	const owned = await db
		.select({ id: categories.id })
		.from(categories)
		.where(
			and(
				inArray(categories.id, categoryIds),
				catalogCategoryAccessCondition(branchIds),
			),
		);
	if (owned.length !== new Set(categoryIds).size)
		throw new ORPCError('BAD_REQUEST', {
			message: 'One or more category assignments are invalid',
		});
}

const itemBody = z.object({
	name: localizedTextInput(100),
	description: localizedTextInput(4000, { englishRequired: false }).default({
		en: '',
	}),
	costPrice: z.number().min(0),
	salePrice: z.number().min(0),
	imageUrl: z.string().default(''),
	categoryIds: z.array(z.string()).default([]),
	branchIds: z.array(z.string()).default([]),
	trackInventory: z.boolean().default(false),
	stock: z.number().int().min(0).default(0),
	onlineOrderingEnabled: z.boolean().default(false),
	isVisible: z.boolean().default(true),
	isOutOfStock: z.boolean().default(false),
});

const listItems = api
	.route({
		method: 'GET',
		path: '/items',
		summary: 'List items',
		tags: ['Items'],
	})
	.output(z.array(itemResult))
	.handler(async ({ context }) => {
		const { branches } = await authorize(context.headers, 'items', 'read');
		const branchIds = branches.map((branch) => branch.id);
		const rows = await db
			.select()
			.from(items)
			.where(catalogItemAccessCondition(branchIds))
			.orderBy(asc(items.name));
		const assignments = rows.length
			? await db
					.select()
					.from(itemCategories)
					.where(
						inArray(
							itemCategories.itemId,
							rows.map((row) => row.id),
						),
					)
			: [];
		return rows.map((row) => ({
			...row,
			costPrice: fromMinorUnits(row.costPrice),
			salePrice: fromMinorUnits(row.salePrice),
			categoryIds: assignments
				.filter((entry) => entry.itemId === row.id)
				.map((entry) => entry.categoryId),
		}));
	});
const getItem = api
	.route({
		method: 'GET',
		path: '/items/{id}',
		summary: 'Get item',
		tags: ['Items'],
	})
	.input(z.object({ id: z.string() }))
	.output(itemResult)
	.handler(async ({ context, input }) => {
		const { branches } = await authorize(context.headers, 'items', 'read');
		const row = await accessibleCatalogItem(
			input.id,
			branches.map((branch) => branch.id),
		);
		if (!row) throw new ORPCError('NOT_FOUND', { message: 'Item not found' });
		const assignments = await db
			.select()
			.from(itemCategories)
			.where(eq(itemCategories.itemId, row.id));
		return {
			...row,
			costPrice: fromMinorUnits(row.costPrice),
			salePrice: fromMinorUnits(row.salePrice),
			categoryIds: assignments.map((entry) => entry.categoryId),
		};
	});
const createItem = api
	.route({
		method: 'POST',
		path: '/items',
		successStatus: 201,
		summary: 'Create item',
		tags: ['Items'],
	})
	.input(itemBody)
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(context.headers, 'items', 'write');
		const { branches, primaryBranch } = authorization;
		const allowed = new Set(branches.map((branch) => branch.id));
		const requestedBranchIds = input.branchIds.length
			? input.branchIds
			: [primaryBranch.id];
		const branchIds = [...new Set(requestedBranchIds)];
		if (
			branchIds.length !== requestedBranchIds.length ||
			branchIds.some((id) => !allowed.has(id))
		)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Invalid branch assignment',
			});
		await validateCategoryIds(
			input.categoryIds,
			branches.map((branch) => branch.id),
		);
		const id = ulid();
		const inventory = inventoryValues(
			input.trackInventory,
			input.stock,
			input.isOutOfStock,
		);
		await db.batch([
			db.insert(items).values({
				id,
				restaurantId: primaryBranch.id,
				categoryId: input.categoryIds[0] ?? null,
				name: input.name,
				slug: await uniqueItemSlug(input.name.en, primaryBranch.id),
				description: input.description,
				costPrice: toMinorUnits(input.costPrice),
				salePrice: toMinorUnits(input.salePrice),
				imageUrl: input.imageUrl || null,
				trackInventory: input.trackInventory,
				stock: inventory.stock,
				onlineOrderingEnabled: input.onlineOrderingEnabled,
				isVisible: input.isVisible,
				isOutOfStock: inventory.isOutOfStock,
			}),
			...(input.categoryIds.length
				? [
						db.insert(itemCategories).values(
							input.categoryIds.map((categoryId) => ({
								id: ulid(),
								itemId: id,
								categoryId,
							})),
						),
					]
				: []),
			db.insert(itemBranches).values(
				branchIds.map((restaurantId) => ({
					id: ulid(),
					itemId: id,
					restaurantId,
					trackInventory: input.trackInventory,
					stock: inventory.stock,
				})),
			),
		]);
		await auditApiMutation(context, authorization, {
			action: 'item.created',
			entityType: 'item',
			entityId: id,
			metadata: { branchIds },
		});
		return { id };
	});
const updateItem = api
	.route({
		method: 'PUT',
		path: '/items/{id}',
		summary: 'Update item',
		tags: ['Items'],
	})
	.input(itemBody.extend({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(context.headers, 'items', 'write');
		const { branches, primaryBranch } = authorization;
		const row = await accessibleCatalogItem(
			input.id,
			branches.map((branch) => branch.id),
		);
		if (!row) throw new ORPCError('NOT_FOUND', { message: 'Item not found' });
		await assertItemAssignmentsAccessible(
			row.id,
			branches.map((branch) => branch.id),
		);
		const allowed = new Set(branches.map((branch) => branch.id));
		const requestedBranchIds = input.branchIds.length
			? input.branchIds
			: [primaryBranch.id];
		const branchIds = [...new Set(requestedBranchIds)];
		if (
			branchIds.length !== requestedBranchIds.length ||
			branchIds.some((id) => !allowed.has(id))
		)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Invalid branch assignment',
			});
		await validateCategoryIds(
			input.categoryIds,
			branches.map((branch) => branch.id),
		);
		const inventory = inventoryValues(
			input.trackInventory,
			input.stock,
			input.isOutOfStock,
		);
		const currentAssignments = await db
			.select()
			.from(itemBranches)
			.where(eq(itemBranches.itemId, row.id));
		const currentByBranch = new Map(
			currentAssignments.map((assignment) => [
				assignment.restaurantId,
				assignment,
			]),
		);
		const assignmentWrites = branchIds.map((restaurantId) => {
			const existing = currentByBranch.get(restaurantId);
			return existing
				? db
						.update(itemBranches)
						.set({
							trackInventory: input.trackInventory,
							stock: inventory.stock,
						})
						.where(eq(itemBranches.id, existing.id))
				: db.insert(itemBranches).values({
						id: ulid(),
						itemId: row.id,
						restaurantId,
						trackInventory: input.trackInventory,
						stock: inventory.stock,
					});
		});
		const removedAssignmentIds = currentAssignments
			.filter((assignment) => !branchIds.includes(assignment.restaurantId))
			.map((assignment) => assignment.id);
		await db.batch([
			db
				.update(items)
				.set({
					name: input.name,
					slug: await uniqueItemSlug(input.name.en, row.restaurantId, row.id),
					description: input.description,
					costPrice: toMinorUnits(input.costPrice),
					salePrice: toMinorUnits(input.salePrice),
					imageUrl: input.imageUrl || null,
					categoryId: input.categoryIds[0] ?? null,
					trackInventory: input.trackInventory,
					stock: inventory.stock,
					onlineOrderingEnabled: input.onlineOrderingEnabled,
					isVisible: input.isVisible,
					isOutOfStock: inventory.isOutOfStock,
				})
				.where(eq(items.id, row.id)),
			db.delete(itemCategories).where(eq(itemCategories.itemId, row.id)),
			...(input.categoryIds.length
				? [
						db.insert(itemCategories).values(
							input.categoryIds.map((categoryId) => ({
								id: ulid(),
								itemId: row.id,
								categoryId,
							})),
						),
					]
				: []),
			...assignmentWrites,
			...(removedAssignmentIds.length
				? [
						db
							.delete(itemBranches)
							.where(inArray(itemBranches.id, removedAssignmentIds)),
					]
				: []),
		]);
		await auditApiMutation(context, authorization, {
			action: 'item.updated',
			entityType: 'item',
			entityId: row.id,
			metadata: { branchIds },
		});
		return { id: row.id };
	});
const deleteItem = api
	.route({
		method: 'DELETE',
		path: '/items/{id}',
		summary: 'Delete item',
		tags: ['Items'],
	})
	.input(z.object({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(context.headers, 'items', 'write');
		const { branches } = authorization;
		const row = await accessibleCatalogItem(
			input.id,
			branches.map((branch) => branch.id),
		);
		if (!row) throw new ORPCError('NOT_FOUND', { message: 'Item not found' });
		await assertItemAssignmentsAccessible(
			row.id,
			branches.map((branch) => branch.id),
		);
		await db.delete(items).where(eq(items.id, row.id));
		await auditApiMutation(context, authorization, {
			action: 'item.deleted',
			entityType: 'item',
			entityId: row.id,
		});
		return { id: row.id };
	});

const categoryBody = z.object({
	name: localizedTextInput(60),
	imageUrl: z.string().default(''),
});
const listCategories = api
	.route({ method: 'GET', path: '/categories', tags: ['Categories'] })
	.output(z.array(categoryResult))
	.handler(async ({ context }) => {
		const { branches } = await authorize(context.headers, 'categories', 'read');
		return db
			.select()
			.from(categories)
			.where(
				catalogCategoryAccessCondition(branches.map((branch) => branch.id)),
			)
			.orderBy(asc(categories.name));
	});
const createCategory = api
	.route({
		method: 'POST',
		path: '/categories',
		successStatus: 201,
		tags: ['Categories'],
	})
	.input(categoryBody)
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(
			context.headers,
			'categories',
			'write',
		);
		const { primaryBranch } = authorization;
		const id = ulid();
		await db.insert(categories).values({
			id,
			restaurantId: primaryBranch.id,
			name: input.name,
			code: `CAT${id.slice(-6).toUpperCase()}`,
			slug: `${slugify(input.name.en)}-${id.slice(-5).toLowerCase()}`,
			imageUrl: input.imageUrl || null,
		});
		await auditApiMutation(context, authorization, {
			action: 'category.created',
			entityType: 'category',
			entityId: id,
		});
		return { id };
	});
const updateCategory = api
	.route({ method: 'PUT', path: '/categories/{id}', tags: ['Categories'] })
	.input(categoryBody.extend({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(
			context.headers,
			'categories',
			'write',
		);
		const { branches } = authorization;
		const row = await db.query.categories.findFirst({
			where: and(
				eq(categories.id, input.id),
				catalogCategoryAccessCondition(branches.map((branch) => branch.id)),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		await assertCategoryAssignmentsAccessible(
			row.id,
			branches.map((branch) => branch.id),
		);
		await db
			.update(categories)
			.set({ name: input.name, imageUrl: input.imageUrl || null })
			.where(eq(categories.id, row.id));
		await auditApiMutation(context, authorization, {
			action: 'category.updated',
			entityType: 'category',
			entityId: row.id,
		});
		return { id: row.id };
	});
const deleteCategory = api
	.route({ method: 'DELETE', path: '/categories/{id}', tags: ['Categories'] })
	.input(z.object({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(
			context.headers,
			'categories',
			'write',
		);
		const { branches } = authorization;
		const row = await db.query.categories.findFirst({
			where: and(
				eq(categories.id, input.id),
				catalogCategoryAccessCondition(branches.map((branch) => branch.id)),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		await assertCategoryAssignmentsAccessible(
			row.id,
			branches.map((branch) => branch.id),
		);
		await db.delete(categories).where(eq(categories.id, row.id));
		await auditApiMutation(context, authorization, {
			action: 'category.deleted',
			entityType: 'category',
			entityId: row.id,
		});
		return { id: row.id };
	});

const discountBody = z.object({
	name: z.string().min(1).max(80),
	code: z.string().min(2).max(30),
	type: z.enum(['percentage', 'fixed']),
	value: z.number().positive(),
	isActive: z.boolean().default(true),
	allBranches: z.boolean().default(true),
	branchIds: z.array(z.string().min(1)).max(100).default([]),
});
const listDiscounts = api
	.route({ method: 'GET', path: '/discounts', tags: ['Discounts'] })
	.output(z.array(discountResult))
	.handler(async ({ context }) => {
		const { restaurant, branches } = await authorize(
			context.headers,
			'discounts',
			'read',
		);
		const rows = await db
			.select()
			.from(discounts)
			.where(eq(discounts.restaurantId, restaurant.id));
		const assignments = rows.length
			? await db
					.select()
					.from(discountBranches)
					.where(
						inArray(
							discountBranches.discountId,
							rows.map((row) => row.id),
						),
					)
			: [];
		const accessibleIds = new Set(branches.map((branch) => branch.id));
		return rows
			.filter(
				(row) =>
					row.allBranches ||
					assignments.some(
						(assignment) =>
							assignment.discountId === row.id &&
							accessibleIds.has(assignment.restaurantId),
					),
			)
			.map((row) => ({
				...row,
				branchIds: assignments
					.filter(
						(assignment) =>
							assignment.discountId === row.id &&
							accessibleIds.has(assignment.restaurantId),
					)
					.map((assignment) => assignment.restaurantId),
			}));
	});
const createDiscount = api
	.route({
		method: 'POST',
		path: '/discounts',
		successStatus: 201,
		tags: ['Discounts'],
	})
	.input(discountBody)
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(
			context.headers,
			'discounts',
			'write',
		);
		const { restaurant, branches, allBusinessBranches } = authorization;
		const accessibleIds = new Set(branches.map((branch) => branch.id));
		const branchIds = [...new Set(input.branchIds)];
		if (branchIds.some((id) => !accessibleIds.has(id)))
			throw new ORPCError('FORBIDDEN', {
				message: 'One or more selected locations are unavailable',
			});
		if (!input.allBranches && !branchIds.length)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Select at least one location',
			});
		if (
			input.allBranches &&
			allBusinessBranches.some((branch) => !accessibleIds.has(branch.id))
		)
			throw new ORPCError('FORBIDDEN', {
				message: 'All-location discounts require access to every location',
			});
		const id = ulid();
		await db.batch([
			db.insert(discounts).values({
				id,
				restaurantId: restaurant.id,
				name: input.name,
				code: input.code.toUpperCase(),
				type: input.type,
				value: storedDiscountValue(input.type, input.value),
				allBranches: input.allBranches,
				isActive: input.isActive,
				usageCount: 0,
				createdAt: new Date(),
			}),
			...(!input.allBranches
				? [
						db.insert(discountBranches).values(
							branchIds.map((restaurantId) => ({
								id: ulid(),
								discountId: id,
								restaurantId,
							})),
						),
					]
				: []),
		]);
		await auditApiMutation(context, authorization, {
			action: 'discount.created',
			entityType: 'discount',
			entityId: id,
			branchId: null,
			metadata: { allBranches: input.allBranches, branchIds },
		});
		return { id };
	});
const updateDiscount = api
	.route({ method: 'PUT', path: '/discounts/{id}', tags: ['Discounts'] })
	.input(discountBody.extend({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(
			context.headers,
			'discounts',
			'write',
		);
		const { restaurant, branches, allBusinessBranches } = authorization;
		const accessibleIds = new Set(branches.map((branch) => branch.id));
		const branchIds = [...new Set(input.branchIds)];
		if (branchIds.some((id) => !accessibleIds.has(id)))
			throw new ORPCError('FORBIDDEN', {
				message: 'One or more selected locations are unavailable',
			});
		if (!input.allBranches && !branchIds.length)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Select at least one location',
			});
		if (
			input.allBranches &&
			allBusinessBranches.some((branch) => !accessibleIds.has(branch.id))
		)
			throw new ORPCError('FORBIDDEN', {
				message: 'All-location discounts require access to every location',
			});
		const row = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, restaurant.id),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		const currentAssignments = await db
			.select({ restaurantId: discountBranches.restaurantId })
			.from(discountBranches)
			.where(eq(discountBranches.discountId, row.id));
		if (
			row.allBranches
				? allBusinessBranches.some((branch) => !accessibleIds.has(branch.id))
				: currentAssignments.some(
						(assignment) => !accessibleIds.has(assignment.restaurantId),
					)
		)
			throw new ORPCError('FORBIDDEN', {
				message: 'This discount includes locations outside your access',
			});
		await db.batch([
			db
				.update(discounts)
				.set({
					name: input.name,
					code: input.code.toUpperCase(),
					type: input.type,
					value: storedDiscountValue(input.type, input.value),
					isActive: input.isActive,
					allBranches: input.allBranches,
				})
				.where(eq(discounts.id, row.id)),
			db
				.delete(discountBranches)
				.where(eq(discountBranches.discountId, row.id)),
			...(!input.allBranches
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
		await auditApiMutation(context, authorization, {
			action: 'discount.updated',
			entityType: 'discount',
			entityId: row.id,
			branchId: null,
			metadata: { allBranches: input.allBranches, branchIds },
		});
		return { id: row.id };
	});
const deleteDiscount = api
	.route({ method: 'DELETE', path: '/discounts/{id}', tags: ['Discounts'] })
	.input(z.object({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(
			context.headers,
			'discounts',
			'write',
		);
		const { restaurant, branches, allBusinessBranches } = authorization;
		const row = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, restaurant.id),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		const accessibleIds = new Set(branches.map((branch) => branch.id));
		const assignments = await db
			.select({ restaurantId: discountBranches.restaurantId })
			.from(discountBranches)
			.where(eq(discountBranches.discountId, row.id));
		if (
			row.allBranches
				? allBusinessBranches.some((branch) => !accessibleIds.has(branch.id))
				: assignments.some(
						(assignment) => !accessibleIds.has(assignment.restaurantId),
					)
		)
			throw new ORPCError('FORBIDDEN', {
				message: 'This discount includes locations outside your access',
			});
		await db.delete(discounts).where(eq(discounts.id, row.id));
		await auditApiMutation(context, authorization, {
			action: 'discount.deleted',
			entityType: 'discount',
			entityId: row.id,
			branchId: null,
		});
		return { id: row.id };
	});

const customerBody = z.object({
	name: z.string().min(1).max(100),
	email: z.string().email().or(z.literal('')),
	phone: z.string().max(40).default(''),
	notes: z.string().max(2000).default(''),
});
const listCustomers = api
	.route({ method: 'GET', path: '/customers', tags: ['Customers'] })
	.output(z.array(customerResult))
	.handler(async ({ context }) => {
		const { restaurant, hasAllBranchAccess } = await authorize(
			context.headers,
			'customers',
			'read',
		);
		assertAllBranchAccess(hasAllBranchAccess);
		return db
			.select()
			.from(customers)
			.where(eq(customers.restaurantId, restaurant.id));
	});
const createCustomer = api
	.route({
		method: 'POST',
		path: '/customers',
		successStatus: 201,
		tags: ['Customers'],
	})
	.input(customerBody)
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(
			context.headers,
			'customers',
			'write',
		);
		const { restaurant, hasAllBranchAccess } = authorization;
		assertAllBranchAccess(hasAllBranchAccess);
		const id = ulid();
		await db.insert(customers).values({
			id,
			restaurantId: restaurant.id,
			...input,
			orderCount: 0,
			totalSpentInCents: 0,
			createdAt: new Date(),
		});
		await auditApiMutation(context, authorization, {
			action: 'customer.created',
			entityType: 'customer',
			entityId: id,
			branchId: null,
		});
		return { id };
	});
const updateCustomer = api
	.route({ method: 'PUT', path: '/customers/{id}', tags: ['Customers'] })
	.input(customerBody.extend({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(
			context.headers,
			'customers',
			'write',
		);
		const { restaurant, hasAllBranchAccess } = authorization;
		assertAllBranchAccess(hasAllBranchAccess);
		const row = await db.query.customers.findFirst({
			where: and(
				eq(customers.id, input.id),
				eq(customers.restaurantId, restaurant.id),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		await db
			.update(customers)
			.set({
				name: input.name,
				email: input.email,
				phone: input.phone,
				notes: input.notes,
			})
			.where(eq(customers.id, row.id));
		await auditApiMutation(context, authorization, {
			action: 'customer.updated',
			entityType: 'customer',
			entityId: row.id,
			branchId: null,
		});
		return { id: row.id };
	});
const deleteCustomer = api
	.route({ method: 'DELETE', path: '/customers/{id}', tags: ['Customers'] })
	.input(z.object({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(
			context.headers,
			'customers',
			'write',
		);
		const { restaurant, hasAllBranchAccess } = authorization;
		assertAllBranchAccess(hasAllBranchAccess);
		const row = await db.query.customers.findFirst({
			where: and(
				eq(customers.id, input.id),
				eq(customers.restaurantId, restaurant.id),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		await db.delete(customers).where(eq(customers.id, row.id));
		await auditApiMutation(context, authorization, {
			action: 'customer.deleted',
			entityType: 'customer',
			entityId: row.id,
			branchId: null,
		});
		return { id: row.id };
	});

const getRestaurant = api
	.route({ method: 'GET', path: '/restaurant', tags: ['Restaurant'] })
	.output(restaurantResult)
	.handler(
		async ({ context }) =>
			(await authorize(context.headers, 'restaurant', 'read')).restaurant,
	);
const updateRestaurant = api
	.route({ method: 'PUT', path: '/restaurant', tags: ['Restaurant'] })
	.input(
		z.object({
			name: z.string().min(2).max(80),
			description: localizedTextInput(4000, { englishRequired: false }),
			website: z.string(),
			logoUrl: z.string(),
			coverUrl: z.string(),
			storefrontStyle: storefrontStyleSchema.optional(),
		}),
	)
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(
			context.headers,
			'restaurant',
			'write',
		);
		const { restaurant, hasAllBranchAccess } = authorization;
		assertAllBranchAccess(hasAllBranchAccess);
		await db
			.update(restaurants)
			.set({
				...input,
				logoUrl: input.logoUrl || null,
				coverUrl: input.coverUrl || null,
				storefrontStyle: input.storefrontStyle,
			})
			.where(eq(restaurants.id, restaurant.id));
		await auditApiMutation(context, authorization, {
			action: 'restaurant.updated',
			entityType: 'restaurant',
			entityId: restaurant.id,
			branchId: null,
		});
		return { id: restaurant.id };
	});

const branchBody = z.object({
	name: z.string().min(2).max(80),
	address: z.string().max(160),
	phone: z.string().max(40),
	email: z.string().email().or(z.literal('')),
	trackInventory: z.boolean(),
});
const listBranches = api
	.route({ method: 'GET', path: '/branches', tags: ['Branches'] })
	.output(z.array(restaurantResult))
	.handler(
		async ({ context }) =>
			(await authorize(context.headers, 'branches', 'read')).branches,
	);
const createBranch = api
	.route({
		method: 'POST',
		path: '/branches',
		successStatus: 201,
		tags: ['Branches'],
	})
	.input(branchBody)
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(context.headers, 'branches', 'write');
		const { restaurant, hasAllBranchAccess } = authorization;
		assertAllBranchAccess(hasAllBranchAccess);
		const id = ulid();
		await db.insert(restaurants).values({
			id,
			ownerId: restaurant.ownerId,
			parentRestaurantId: restaurant.id,
			name: input.name,
			slug: `${slugify(input.name)}-${id.slice(-5).toLowerCase()}`,
			address: input.address,
			phone: input.phone,
			email: input.email,
			trackInventory: input.trackInventory,
			isPrimary: false,
		});
		await auditApiMutation(context, authorization, {
			action: 'branch.created',
			entityType: 'branch',
			entityId: id,
			branchId: id,
		});
		return { id };
	});
const updateBranch = api
	.route({ method: 'PUT', path: '/branches/{id}', tags: ['Branches'] })
	.input(branchBody.extend({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(context.headers, 'branches', 'write');
		const { restaurant, branches } = authorization;
		const accessibleIds = branches.map((branch) => branch.id);
		const row = await db.query.restaurants.findFirst({
			where: and(
				eq(restaurants.id, input.id),
				eq(restaurants.parentRestaurantId, restaurant.id),
				inArray(restaurants.id, accessibleIds),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		await db
			.update(restaurants)
			.set({
				name: input.name,
				address: input.address,
				phone: input.phone,
				email: input.email,
				trackInventory: input.trackInventory,
			})
			.where(eq(restaurants.id, row.id));
		await auditApiMutation(context, authorization, {
			action: 'branch.updated',
			entityType: 'branch',
			entityId: row.id,
			branchId: row.id,
		});
		return { id: row.id };
	});
const deleteBranch = api
	.route({ method: 'DELETE', path: '/branches/{id}', tags: ['Branches'] })
	.input(z.object({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(context.headers, 'branches', 'write');
		const { restaurant, branches } = authorization;
		const accessibleIds = branches.map((branch) => branch.id);
		const row = await db.query.restaurants.findFirst({
			where: and(
				eq(restaurants.id, input.id),
				eq(restaurants.parentRestaurantId, restaurant.id),
				eq(restaurants.isPrimary, false),
				inArray(restaurants.id, accessibleIds),
			),
		});
		if (!row)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Primary or root branches cannot be deleted',
			});
		await db.delete(restaurants).where(eq(restaurants.id, row.id));
		await auditApiMutation(context, authorization, {
			action: 'branch.deleted',
			entityType: 'branch',
			entityId: row.id,
			branchId: null,
		});
		return { id: row.id };
	});

export const publicApiRouter = {
	items: {
		list: listItems,
		get: getItem,
		create: createItem,
		update: updateItem,
		delete: deleteItem,
	},
	categories: {
		list: listCategories,
		create: createCategory,
		update: updateCategory,
		delete: deleteCategory,
	},
	discounts: {
		list: listDiscounts,
		create: createDiscount,
		update: updateDiscount,
		delete: deleteDiscount,
	},
	customers: {
		list: listCustomers,
		create: createCustomer,
		update: updateCustomer,
		delete: deleteCustomer,
	},
	restaurant: { get: getRestaurant, update: updateRestaurant },
	branches: {
		list: listBranches,
		create: createBranch,
		update: updateBranch,
		delete: deleteBranch,
	},
};
