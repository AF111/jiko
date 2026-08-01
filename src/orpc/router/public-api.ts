import { env } from 'cloudflare:workers';
import { ORPCError } from '@orpc/server';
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
import {
	categoryEnglishNameExists,
	itemEnglishNameExists,
} from '#/lib/catalog-names.server';
import { writeAuditLogBestEffort } from '#/lib/audit-log.server';
import { deleteBranchAndOperationalData } from '#/lib/branch-lifecycle.server';
import { deleteCustomerRecord } from '#/lib/customer-management.server';
import {
	assertUniqueCustomerIdentity,
	customerIdentityValues,
	throwCustomerIdentityConstraint,
} from '#/lib/customer-identity.server';
import { createResponsiveWebpVariants } from '#/lib/image-optimization.server';
import { supportedImageMimeTypes } from '#/lib/image-file';
import {
	ImageUploadError,
	MAX_IMAGE_UPLOAD_BYTES,
	storeTenantImage,
	type ImageStorageScope,
} from '#/lib/image-storage.server';
import { localizedTextInput, localizedTextSchema } from '#/lib/localized-text';
import { storefrontStyleSchema } from '#/lib/storefront-style';
import { procedure, type ORPCContext } from '../server';

const api = procedure;

const resources = [
	'items',
	'categories',
	'discounts',
	'customers',
	'restaurant',
	'branches',
] as const;
type Resource = (typeof resources)[number];
const publicImageScopes = ['items', 'categories', 'restaurant'] as const;
type PublicImageScope = (typeof publicImageScopes)[number];
const publicImageScopeConfig = {
	items: { resource: 'items', storageScope: 'items' },
	categories: { resource: 'categories', storageScope: 'categories' },
	restaurant: { resource: 'restaurant', storageScope: 'business' },
} as const satisfies Record<
	PublicImageScope,
	{ resource: Resource; storageScope: ImageStorageScope }
>;
type ApiKeyMetadata = {
	restaurantId?: unknown;
	restaurantIds?: unknown;
};

const idResult = z.object({ id: z.string() });
const idInput = z.object({ id: z.string().min(1) });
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
	imageBlurHash: z.string().nullable(),
	badge: z.string().nullable(),
	trackInventory: z.boolean(),
	stock: z.number(),
	onlineOrderingEnabled: z.boolean(),
	isVisible: z.boolean(),
	isOutOfStock: z.boolean(),
	isAvailable: z.boolean(),
	sortOrder: z.number(),
	updatedAt: z.date(),
	categoryIds: z.array(z.string()),
	branchIds: z.array(z.string()),
	branchAvailability: z.array(
		z.object({ branchId: z.string(), isAvailable: z.boolean() }),
	),
});
const categoryResult = z.object({
	id: z.string(),
	restaurantId: z.string(),
	name: localizedTextSchema,
	description: localizedTextSchema,
	code: z.string(),
	slug: z.string(),
	imageUrl: z.string().nullable(),
	imageBlurHash: z.string().nullable(),
	sortOrder: z.number(),
	updatedAt: z.date(),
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

function parseApiKeyRestaurantIds(rawMetadata: unknown) {
	let metadata: ApiKeyMetadata | null;
	try {
		metadata =
			typeof rawMetadata === 'string'
				? (JSON.parse(rawMetadata) as ApiKeyMetadata)
				: (rawMetadata as ApiKeyMetadata | null);
	} catch {
		throw new ORPCError('FORBIDDEN', {
			message: 'API key metadata is invalid',
		});
	}

	const isLegacyBusinessWideKey = !Array.isArray(metadata?.restaurantIds);
	const candidateIds: unknown[] = Array.isArray(metadata?.restaurantIds)
		? metadata.restaurantIds
		: [metadata?.restaurantId];
	const restaurantIds = [
		...new Set(
			candidateIds.filter(
				(value): value is string =>
					typeof value === 'string' && value.length > 0,
			),
		),
	];
	if (!restaurantIds.length)
		throw new ORPCError('FORBIDDEN', {
			message: 'API key is not assigned to a restaurant',
		});
	return { isLegacyBusinessWideKey, restaurantIds };
}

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
	const activeBranchId = headers.get('branch-id');
	if (!activeBranchId)
		throw new ORPCError('BAD_REQUEST', {
			message: 'Missing branch-id header',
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

	const { isLegacyBusinessWideKey, restaurantIds: keyRestaurantIds } =
		parseApiKeyRestaurantIds(verified.key.metadata);

	const activeBranch = await db.query.restaurants.findFirst({
		where: and(
			eq(restaurants.id, activeBranchId),
			isNull(restaurants.disabledAt),
		),
	});
	if (!activeBranch)
		throw new ORPCError('NOT_FOUND', { message: 'Location not found' });
	const restaurant =
		activeBranch.parentRestaurantId === null
			? activeBranch
			: await db.query.restaurants.findFirst({
					where: and(
						eq(restaurants.id, activeBranch.parentRestaurantId),
						isNull(restaurants.parentRestaurantId),
					),
				});
	if (!restaurant)
		throw new ORPCError('NOT_FOUND', { message: 'Restaurant not found' });
	const keyCanAccessActiveBranch = isLegacyBusinessWideKey
		? keyRestaurantIds.includes(restaurant.id)
		: keyRestaurantIds.includes(activeBranch.id);
	if (!keyCanAccessActiveBranch)
		throw new ORPCError('FORBIDDEN', {
			message: 'API key is not assigned to this location',
		});

	const membership = await db.query.restaurantMembers.findFirst({
		where: and(
			eq(restaurantMembers.restaurantId, restaurant.id),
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
			and(
				isNull(restaurants.disabledAt),
				or(
					eq(restaurants.id, restaurant.id),
					eq(restaurants.parentRestaurantId, restaurant.id),
				),
			),
		)
		.orderBy(asc(restaurants.name));
	const keyRestaurantIdSet = new Set(keyRestaurantIds);
	let branches = isLegacyBusinessWideKey
		? allBusinessBranches
		: allBusinessBranches.filter((branch) => keyRestaurantIdSet.has(branch.id));
	if (membership && !membership.allBranches) {
		const assignments = await db
			.select({ restaurantId: restaurantMemberBranches.restaurantId })
			.from(restaurantMemberBranches)
			.where(eq(restaurantMemberBranches.memberId, membership.id));
		const assignedIds = new Set(assignments.map((row) => row.restaurantId));
		branches = branches.filter((branch) => assignedIds.has(branch.id));
	}
	if (!branches.some((branch) => branch.id === activeBranch.id))
		throw new ORPCError('FORBIDDEN', {
			message: 'API key owner no longer has access to this location',
		});
	return {
		restaurant,
		branches,
		allBusinessBranches,
		activeBranch,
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
	context: ORPCContext,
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
			'branchId' in input ? input.branchId : authorization.activeBranch.id,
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

function serializeDiscount<T extends typeof discounts.$inferSelect>(row: T) {
	return {
		...row,
		value: row.type === 'fixed' ? fromMinorUnits(row.value) : row.value,
	};
}

const itemBody = z.object({
	name: localizedTextInput(100),
	description: localizedTextInput(4000, { englishRequired: false }).default({
		en: '',
	}),
	costPrice: z.number().min(0),
	salePrice: z.number().min(0),
	imageUrl: z.string().default(''),
	imageBlurHash: z.string().max(200).default(''),
	categoryIds: z.array(z.string()).default([]),
	branchIds: z.array(z.string()).default([]),
	unavailableBranchIds: z.array(z.string()).default([]),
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
		const rowIds = rows.map((row) => row.id);
		const [categoryAssignments, branchAssignments] = rowIds.length
			? await Promise.all([
					db
						.select()
						.from(itemCategories)
						.where(inArray(itemCategories.itemId, rowIds)),
					db
						.select()
						.from(itemBranches)
						.where(inArray(itemBranches.itemId, rowIds)),
				])
			: [[], []];
		return rows.map((row) => ({
			...row,
			costPrice: fromMinorUnits(row.costPrice),
			salePrice: fromMinorUnits(row.salePrice),
			categoryIds: categoryAssignments
				.filter((entry) => entry.itemId === row.id)
				.map((entry) => entry.categoryId),
			branchIds: branchAssignments
				.filter(
					(entry) =>
						entry.itemId === row.id && branchIds.includes(entry.restaurantId),
				)
				.map((entry) => entry.restaurantId),
			branchAvailability: branchAssignments
				.filter(
					(entry) =>
						entry.itemId === row.id && branchIds.includes(entry.restaurantId),
				)
				.map((entry) => ({
					branchId: entry.restaurantId,
					isAvailable: entry.isAvailable,
				})),
		}));
	});
const getItem = api
	.route({
		method: 'GET',
		path: '/items/{id}',
		summary: 'Get item',
		tags: ['Items'],
	})
	.input(idInput)
	.output(itemResult)
	.handler(async ({ context, input }) => {
		const { branches } = await authorize(context.headers, 'items', 'read');
		const row = await accessibleCatalogItem(
			input.id,
			branches.map((branch) => branch.id),
		);
		if (!row) throw new ORPCError('NOT_FOUND', { message: 'Item not found' });
		const [categoryAssignments, branchAssignments] = await Promise.all([
			db.select().from(itemCategories).where(eq(itemCategories.itemId, row.id)),
			db.select().from(itemBranches).where(eq(itemBranches.itemId, row.id)),
		]);
		const accessibleBranchIds = new Set(branches.map((branch) => branch.id));
		return {
			...row,
			costPrice: fromMinorUnits(row.costPrice),
			salePrice: fromMinorUnits(row.salePrice),
			categoryIds: categoryAssignments.map((entry) => entry.categoryId),
			branchIds: branchAssignments
				.filter((entry) => accessibleBranchIds.has(entry.restaurantId))
				.map((entry) => entry.restaurantId),
			branchAvailability: branchAssignments
				.filter((entry) => accessibleBranchIds.has(entry.restaurantId))
				.map((entry) => ({
					branchId: entry.restaurantId,
					isAvailable: entry.isAvailable,
				})),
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
		const { activeBranch, branches } = authorization;
		if (await itemEnglishNameExists(input.name.en, activeBranch.id))
			throw new ORPCError('CONFLICT', {
				message: 'An item with this name already exists in this location',
			});
		const allowed = new Set(branches.map((branch) => branch.id));
		const requestedBranchIds = input.branchIds.length
			? input.branchIds
			: [activeBranch.id];
		const branchIds = [...new Set(requestedBranchIds)];
		if (
			branchIds.length !== requestedBranchIds.length ||
			branchIds.some((id) => !allowed.has(id))
		)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Invalid branch assignment',
			});
		const unavailableBranchIds = new Set(input.unavailableBranchIds);
		if (
			unavailableBranchIds.size !== input.unavailableBranchIds.length ||
			input.unavailableBranchIds.some((id) => !branchIds.includes(id))
		)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Invalid branch availability',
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
				restaurantId: activeBranch.id,
				categoryId: input.categoryIds[0] ?? null,
				name: input.name,
				slug: await uniqueItemSlug(input.name.en, activeBranch.id),
				description: input.description,
				costPrice: toMinorUnits(input.costPrice),
				salePrice: toMinorUnits(input.salePrice),
				imageUrl: input.imageUrl || null,
				imageBlurHash: input.imageUrl ? input.imageBlurHash || null : null,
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
					isAvailable: !unavailableBranchIds.has(restaurantId),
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
	.input(itemBody.extend(idInput.shape))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(context.headers, 'items', 'write');
		const { activeBranch, branches } = authorization;
		const row = await accessibleCatalogItem(
			input.id,
			branches.map((branch) => branch.id),
		);
		if (!row) throw new ORPCError('NOT_FOUND', { message: 'Item not found' });
		await assertItemAssignmentsAccessible(
			row.id,
			branches.map((branch) => branch.id),
		);
		if (await itemEnglishNameExists(input.name.en, row.restaurantId, row.id))
			throw new ORPCError('CONFLICT', {
				message: 'An item with this name already exists in this location',
			});
		const allowed = new Set(branches.map((branch) => branch.id));
		const requestedBranchIds = input.branchIds.length
			? input.branchIds
			: [activeBranch.id];
		const branchIds = [...new Set(requestedBranchIds)];
		if (
			branchIds.length !== requestedBranchIds.length ||
			branchIds.some((id) => !allowed.has(id))
		)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Invalid branch assignment',
			});
		const unavailableBranchIds = new Set(input.unavailableBranchIds);
		if (
			unavailableBranchIds.size !== input.unavailableBranchIds.length ||
			input.unavailableBranchIds.some((id) => !branchIds.includes(id))
		)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Invalid branch availability',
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
							isAvailable: !unavailableBranchIds.has(restaurantId),
						})
						.where(eq(itemBranches.id, existing.id))
				: db.insert(itemBranches).values({
						id: ulid(),
						itemId: row.id,
						restaurantId,
						trackInventory: input.trackInventory,
						stock: inventory.stock,
						isAvailable: !unavailableBranchIds.has(restaurantId),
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
					imageBlurHash: input.imageUrl ? input.imageBlurHash || null : null,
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
	.input(idInput)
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
	description: localizedTextInput(400, { englishRequired: false }).default({
		en: '',
	}),
	imageUrl: z.string().default(''),
	imageBlurHash: z.string().max(200).default(''),
});
const listCategories = api
	.route({
		method: 'GET',
		path: '/categories',
		summary: 'List categories',
		tags: ['Categories'],
	})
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
const getCategory = api
	.route({
		method: 'GET',
		path: '/categories/{id}',
		summary: 'Get category',
		tags: ['Categories'],
	})
	.input(idInput)
	.output(categoryResult)
	.handler(async ({ context, input }) => {
		const { branches } = await authorize(context.headers, 'categories', 'read');
		const row = await db.query.categories.findFirst({
			where: and(
				eq(categories.id, input.id),
				catalogCategoryAccessCondition(branches.map((branch) => branch.id)),
			),
		});
		if (!row)
			throw new ORPCError('NOT_FOUND', {
				message: 'Category not found',
			});
		return row;
	});
const createCategory = api
	.route({
		method: 'POST',
		path: '/categories',
		successStatus: 201,
		summary: 'Create category',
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
		const { activeBranch } = authorization;
		const id = ulid();
		if (await categoryEnglishNameExists(input.name.en, activeBranch.id)) {
			throw new ORPCError('CONFLICT', {
				message: 'A category with this name already exists in this location',
			});
		}

		await db.insert(categories).values({
			id,
			restaurantId: activeBranch.id,
			name: input.name,
			description: input.description,
			code: `CAT${id.slice(-6).toUpperCase()}`,
			slug: `${slugify(input.name.en)}-${id.slice(-5).toLowerCase()}`,
			imageUrl: input.imageUrl || null,
			imageBlurHash: input.imageUrl ? input.imageBlurHash || null : null,
		});
		await auditApiMutation(context, authorization, {
			action: 'category.created',
			entityType: 'category',
			entityId: id,
		});
		return { id };
	});
const updateCategory = api
	.route({
		method: 'PUT',
		path: '/categories/{id}',
		summary: 'Update category',
		tags: ['Categories'],
	})
	.input(categoryBody.extend(idInput.shape))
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
		if (!row)
			throw new ORPCError('NOT_FOUND', {
				message: 'Category not found',
			});
		await assertCategoryAssignmentsAccessible(
			row.id,
			branches.map((branch) => branch.id),
		);

		if (
			await categoryEnglishNameExists(input.name.en, row.restaurantId, row.id)
		) {
			throw new ORPCError('CONFLICT', {
				message: 'A category with this name already exists in this location',
			});
		}

		await db
			.update(categories)
			.set({
				name: input.name,
				description: input.description,
				imageUrl: input.imageUrl || null,
				imageBlurHash: input.imageUrl ? input.imageBlurHash || null : null,
			})
			.where(eq(categories.id, row.id));
		await auditApiMutation(context, authorization, {
			action: 'category.updated',
			entityType: 'category',
			entityId: row.id,
		});
		return { id: row.id };
	});
const deleteCategory = api
	.route({
		method: 'DELETE',
		path: '/categories/{id}',
		summary: 'Delete category',
		tags: ['Categories'],
	})
	.input(idInput)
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
		if (!row)
			throw new ORPCError('NOT_FOUND', {
				message: 'Category not found',
			});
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
	.route({
		method: 'GET',
		path: '/discounts',
		summary: 'List discounts',
		tags: ['Discounts'],
	})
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
			.where(eq(discounts.restaurantId, restaurant.id))
			.orderBy(asc(discounts.name));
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
				...serializeDiscount(row),
				branchIds: assignments
					.filter(
						(assignment) =>
							assignment.discountId === row.id &&
							accessibleIds.has(assignment.restaurantId),
					)
					.map((assignment) => assignment.restaurantId),
			}));
	});
const getDiscount = api
	.route({
		method: 'GET',
		path: '/discounts/{id}',
		summary: 'Get discount',
		tags: ['Discounts'],
	})
	.input(idInput)
	.output(discountResult)
	.handler(async ({ context, input }) => {
		const { restaurant, branches } = await authorize(
			context.headers,
			'discounts',
			'read',
		);
		const row = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, restaurant.id),
			),
		});
		if (!row)
			throw new ORPCError('NOT_FOUND', {
				message: 'Discount not found',
			});
		const assignments = await db
			.select({ restaurantId: discountBranches.restaurantId })
			.from(discountBranches)
			.where(eq(discountBranches.discountId, row.id));
		const accessibleIds = new Set(branches.map((branch) => branch.id));
		const branchIds = assignments
			.filter((assignment) => accessibleIds.has(assignment.restaurantId))
			.map((assignment) => assignment.restaurantId);
		if (!row.allBranches && !branchIds.length)
			throw new ORPCError('NOT_FOUND', {
				message: 'Discount not found',
			});
		return {
			...serializeDiscount(row),
			branchIds,
		};
	});
const createDiscount = api
	.route({
		method: 'POST',
		path: '/discounts',
		successStatus: 201,
		summary: 'Create discount',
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
	.route({
		method: 'PUT',
		path: '/discounts/{id}',
		summary: 'Update discount',
		tags: ['Discounts'],
	})
	.input(discountBody.extend(idInput.shape))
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
		if (!row)
			throw new ORPCError('NOT_FOUND', {
				message: 'Discount not found',
			});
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
	.route({
		method: 'DELETE',
		path: '/discounts/{id}',
		summary: 'Delete discount',
		tags: ['Discounts'],
	})
	.input(idInput)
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
		if (!row)
			throw new ORPCError('NOT_FOUND', {
				message: 'Discount not found',
			});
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

const customerBody = z
	.object({
		name: z.string().trim().min(1).max(100),
		email: z.string().trim().email().or(z.literal('')),
		phone: z.string().trim().max(40).default(''),
		notes: z.string().trim().max(2000).default(''),
	})
	.refine((value) => value.phone || value.email, {
		message: 'Enter a phone number or email address',
		path: ['phone'],
	});
const listCustomers = api
	.route({
		method: 'GET',
		path: '/customers',
		summary: 'List customers',
		tags: ['Customers'],
	})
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
			.where(eq(customers.restaurantId, restaurant.id))
			.orderBy(asc(customers.name));
	});
const getCustomer = api
	.route({
		method: 'GET',
		path: '/customers/{id}',
		summary: 'Get customer',
		tags: ['Customers'],
	})
	.input(idInput)
	.output(customerResult)
	.handler(async ({ context, input }) => {
		const { restaurant, hasAllBranchAccess } = await authorize(
			context.headers,
			'customers',
			'read',
		);
		assertAllBranchAccess(hasAllBranchAccess);
		const row = await db.query.customers.findFirst({
			where: and(
				eq(customers.id, input.id),
				eq(customers.restaurantId, restaurant.id),
			),
		});
		if (!row)
			throw new ORPCError('NOT_FOUND', {
				message: 'Customer not found',
			});
		return row;
	});
const createCustomer = api
	.route({
		method: 'POST',
		path: '/customers',
		successStatus: 201,
		summary: 'Create customer',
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
		const identity = customerIdentityValues(input);
		await assertUniqueCustomerIdentity({
			restaurantId: restaurant.id,
			phoneKey: identity.phoneKey,
			email: identity.email,
		});
		try {
			await db.insert(customers).values({
				id,
				restaurantId: restaurant.id,
				name: input.name,
				...identity,
				notes: input.notes,
				orderCount: 0,
				totalSpentInCents: 0,
				createdAt: new Date(),
			});
		} catch (cause) {
			throwCustomerIdentityConstraint(cause);
		}
		await auditApiMutation(context, authorization, {
			action: 'customer.created',
			entityType: 'customer',
			entityId: id,
			branchId: null,
		});
		return { id };
	});
const updateCustomer = api
	.route({
		method: 'PUT',
		path: '/customers/{id}',
		summary: 'Update customer',
		tags: ['Customers'],
	})
	.input(customerBody.safeExtend(idInput.shape))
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
		if (!row)
			throw new ORPCError('NOT_FOUND', {
				message: 'Customer not found',
			});
		const identity = customerIdentityValues(input);
		await assertUniqueCustomerIdentity({
			restaurantId: restaurant.id,
			phoneKey: identity.phoneKey,
			email: identity.email,
			excludeCustomerId: row.id,
		});
		try {
			await db
				.update(customers)
				.set({
					name: input.name,
					...identity,
					notes: input.notes,
				})
				.where(eq(customers.id, row.id));
		} catch (cause) {
			throwCustomerIdentityConstraint(cause);
		}
		await auditApiMutation(context, authorization, {
			action: 'customer.updated',
			entityType: 'customer',
			entityId: row.id,
			branchId: null,
		});
		return { id: row.id };
	});
const deleteCustomer = api
	.route({
		method: 'DELETE',
		path: '/customers/{id}',
		summary: 'Delete customer',
		tags: ['Customers'],
	})
	.input(idInput)
	.output(idResult)
	.handler(async ({ context, input }) => {
		const authorization = await authorize(
			context.headers,
			'customers',
			'write',
		);
		const { restaurant, hasAllBranchAccess } = authorization;
		assertAllBranchAccess(hasAllBranchAccess);
		const row = await deleteCustomerRecord({
			customerId: input.id,
			restaurantId: restaurant.id,
		});
		await auditApiMutation(context, authorization, {
			action: 'customer.deleted',
			entityType: 'customer',
			entityId: row.id,
			branchId: null,
		});
		return { id: row.id };
	});

const getRestaurant = api
	.route({
		method: 'GET',
		path: '/restaurant',
		summary: 'Get restaurant',
		tags: ['Restaurant'],
	})
	.output(restaurantResult)
	.handler(
		async ({ context }) =>
			(await authorize(context.headers, 'restaurant', 'read')).restaurant,
	);
const updateRestaurant = api
	.route({
		method: 'PUT',
		path: '/restaurant',
		summary: 'Update restaurant',
		tags: ['Restaurant'],
	})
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
	.route({
		method: 'GET',
		path: '/branches',
		summary: 'List branches',
		tags: ['Branches'],
	})
	.output(z.array(restaurantResult))
	.handler(
		async ({ context }) =>
			(await authorize(context.headers, 'branches', 'read')).branches,
	);
const getBranch = api
	.route({
		method: 'GET',
		path: '/branches/{id}',
		summary: 'Get branch',
		tags: ['Branches'],
	})
	.input(idInput)
	.output(restaurantResult)
	.handler(async ({ context, input }) => {
		const { branches } = await authorize(context.headers, 'branches', 'read');
		const row = branches.find((branch) => branch.id === input.id);
		if (!row)
			throw new ORPCError('NOT_FOUND', {
				message: 'Branch not found',
			});
		return row;
	});
const createBranch = api
	.route({
		method: 'POST',
		path: '/branches',
		successStatus: 201,
		summary: 'Create branch',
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
	.route({
		method: 'PUT',
		path: '/branches/{id}',
		summary: 'Update branch',
		tags: ['Branches'],
	})
	.input(branchBody.extend(idInput.shape))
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
		if (!row)
			throw new ORPCError('NOT_FOUND', {
				message: 'Branch not found',
			});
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
	.route({
		method: 'DELETE',
		path: '/branches/{id}',
		summary: 'Delete branch',
		tags: ['Branches'],
	})
	.input(idInput)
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
		await deleteBranchAndOperationalData(row.id, restaurant.id);
		await auditApiMutation(context, authorization, {
			action: 'branch.deleted',
			entityType: 'branch',
			entityId: row.id,
			branchId: null,
		});
		return { id: row.id };
	});

const uploadImage = api
	.route({
		method: 'POST',
		path: '/images',
		successStatus: 201,
		summary: 'Upload image',
		tags: ['Images'],
	})
	.input(
		z.object({
			scope: z.enum(publicImageScopes),
			file: z
				.file()
				.max(MAX_IMAGE_UPLOAD_BYTES, 'Images must be 5 MB or smaller')
				.mime([...supportedImageMimeTypes], 'Use JPG, PNG, WebP, or AVIF'),
		}),
	)
	.output(
		z.object({
			url: z.string(),
			key: z.string(),
			originalUrl: z.string(),
			originalKey: z.string(),
			contentType: z.enum(supportedImageMimeTypes),
			size: z.number().int().nonnegative(),
			width: z.number().int().positive(),
			height: z.number().int().positive(),
			variants: z.array(
				z.object({
					url: z.string(),
					key: z.string(),
					width: z.number().int().positive(),
					height: z.number().int().positive(),
					size: z.number().int().nonnegative(),
					contentType: z.literal('image/webp'),
				}),
			),
		}),
	)
	.handler(async ({ context, input }) => {
		const scopeConfig = publicImageScopeConfig[input.scope];
		const authorization = await authorize(
			context.headers,
			scopeConfig.resource,
			'write',
		);
		if (input.scope === 'restaurant')
			assertAllBranchAccess(authorization.hasAllBranchAccess);

		const runtime = env as unknown as {
			JIKO_PUBLIC_BUCKET?: R2Bucket;
			R2_PUBLIC_URL?: string;
		};
		let result: Awaited<ReturnType<typeof storeTenantImage>>;
		try {
			result = await storeTenantImage({
				bucket: runtime.JIKO_PUBLIC_BUCKET,
				configuredPublicBase: runtime.R2_PUBLIC_URL,
				file: input.file,
				optimizeImage: createResponsiveWebpVariants,
				ownerId: authorization.actorUserId,
				requestUrl: context.requestUrl.toString(),
				restaurantId: authorization.restaurant.id,
				scope: scopeConfig.storageScope,
			});
		} catch (cause) {
			if (cause instanceof ImageUploadError)
				throw new ORPCError(cause.code, {
					message: cause.message,
				});
			throw cause;
		}
		await auditApiMutation(context, authorization, {
			action: 'image.uploaded',
			entityType: 'image',
			entityId: result.key,
			metadata: {
				scope: input.scope,
				contentType: result.contentType,
				size: result.size,
			},
		});
		return result;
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
		get: getCategory,
		create: createCategory,
		update: updateCategory,
		delete: deleteCategory,
	},
	discounts: {
		list: listDiscounts,
		get: getDiscount,
		create: createDiscount,
		update: updateDiscount,
		delete: deleteDiscount,
	},
	customers: {
		list: listCustomers,
		get: getCustomer,
		create: createCustomer,
		update: updateCustomer,
		delete: deleteCustomer,
	},
	restaurant: { get: getRestaurant, update: updateRestaurant },
	branches: {
		list: listBranches,
		get: getBranch,
		create: createBranch,
		update: updateBranch,
		delete: deleteBranch,
	},
	images: { upload: uploadImage },
};
