import { ORPCError, os } from '@orpc/server';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { ulid } from 'ulidx';
import slugify from '@sindresorhus/slugify';
import { auth } from '#/auth/auth';
import { db } from '#/db';
import {
	categories,
	customers,
	discounts,
	itemBranches,
	itemCategories,
	items,
	restaurantMembers,
	restaurants,
} from '#/db/schema';
import {
	fromMinorUnits,
	inventoryValues,
	storedDiscountValue,
	toMinorUnits,
} from '#/lib/business-rules';
import { localizedTextInput, localizedTextSchema } from '#/lib/localized-text';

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
	const metadata =
		typeof rawMetadata === 'string'
			? (JSON.parse(rawMetadata) as { restaurantId?: string })
			: (rawMetadata as { restaurantId?: string } | null);
	if (!metadata?.restaurantId)
		throw new ORPCError('FORBIDDEN', {
			message: 'API key is not assigned to a restaurant',
		});
	const membership = await db.query.restaurantMembers.findFirst({
		where: and(
			eq(restaurantMembers.restaurantId, metadata.restaurantId),
			eq(restaurantMembers.userId, verified.key.referenceId),
		),
	});
	if (!membership)
		throw new ORPCError('FORBIDDEN', {
			message: 'API key owner no longer has restaurant access',
		});
	const restaurant = await db.query.restaurants.findFirst({
		where: and(
			eq(restaurants.id, metadata.restaurantId),
			isNull(restaurants.parentRestaurantId),
		),
	});
	if (!restaurant)
		throw new ORPCError('NOT_FOUND', { message: 'Restaurant not found' });
	const branches = await db
		.select()
		.from(restaurants)
		.where(
			or(
				eq(restaurants.id, restaurant.id),
				eq(restaurants.parentRestaurantId, restaurant.id),
			),
		);
	const primaryBranch =
		branches.find((branch) => branch.isPrimary) ?? restaurant;
	return { restaurant, branches, primaryBranch };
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
				inArray(categories.restaurantId, branchIds),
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
			.where(inArray(items.restaurantId, branchIds))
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
		const row = await db.query.items.findFirst({
			where: and(
				eq(items.id, input.id),
				inArray(
					items.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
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
		const { branches, primaryBranch } = await authorize(
			context.headers,
			'items',
			'write',
		);
		const allowed = new Set(branches.map((branch) => branch.id));
		const branchIds = input.branchIds.length
			? input.branchIds
			: [primaryBranch.id];
		if (branchIds.some((id) => !allowed.has(id)))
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
		await db
			.insert(items)
			.values({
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
			});
		if (input.categoryIds.length)
			await db
				.insert(itemCategories)
				.values(
					input.categoryIds.map((categoryId) => ({
						id: ulid(),
						itemId: id,
						categoryId,
					})),
				);
		await db
			.insert(itemBranches)
			.values(
				branchIds.map((restaurantId) => ({
					id: ulid(),
					itemId: id,
					restaurantId,
					trackInventory: input.trackInventory,
					stock: inventory.stock,
				})),
			);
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
		const { branches, primaryBranch } = await authorize(
			context.headers,
			'items',
			'write',
		);
		const row = await db.query.items.findFirst({
			where: and(
				eq(items.id, input.id),
				inArray(
					items.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND', { message: 'Item not found' });
		const allowed = new Set(branches.map((branch) => branch.id));
		const branchIds = input.branchIds.length
			? input.branchIds
			: [primaryBranch.id];
		if (branchIds.some((id) => !allowed.has(id)))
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
		await db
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
			.where(eq(items.id, row.id));
		await db.delete(itemCategories).where(eq(itemCategories.itemId, row.id));
		if (input.categoryIds.length)
			await db
				.insert(itemCategories)
				.values(
					input.categoryIds.map((categoryId) => ({
						id: ulid(),
						itemId: row.id,
						categoryId,
					})),
				);
		await db.delete(itemBranches).where(eq(itemBranches.itemId, row.id));
		await db
			.insert(itemBranches)
			.values(
				branchIds.map((restaurantId) => ({
					id: ulid(),
					itemId: row.id,
					restaurantId,
					trackInventory: input.trackInventory,
					stock: inventory.stock,
				})),
			);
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
		const { branches } = await authorize(context.headers, 'items', 'write');
		const row = await db.query.items.findFirst({
			where: and(
				eq(items.id, input.id),
				inArray(
					items.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND', { message: 'Item not found' });
		await db.delete(items).where(eq(items.id, row.id));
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
				inArray(
					categories.restaurantId,
					branches.map((branch) => branch.id),
				),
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
		const { primaryBranch } = await authorize(
			context.headers,
			'categories',
			'write',
		);
		const id = ulid();
		await db
			.insert(categories)
			.values({
				id,
				restaurantId: primaryBranch.id,
				name: input.name,
				code: '',
				slug: `${slugify(input.name.en)}-${id.slice(-5).toLowerCase()}`,
				imageUrl: input.imageUrl || null,
			});
		return { id };
	});
const updateCategory = api
	.route({ method: 'PUT', path: '/categories/{id}', tags: ['Categories'] })
	.input(categoryBody.extend({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const { branches } = await authorize(
			context.headers,
			'categories',
			'write',
		);
		const row = await db.query.categories.findFirst({
			where: and(
				eq(categories.id, input.id),
				inArray(
					categories.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		await db
			.update(categories)
			.set({ name: input.name, imageUrl: input.imageUrl || null })
			.where(eq(categories.id, row.id));
		return { id: row.id };
	});
const deleteCategory = api
	.route({ method: 'DELETE', path: '/categories/{id}', tags: ['Categories'] })
	.input(z.object({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const { branches } = await authorize(
			context.headers,
			'categories',
			'write',
		);
		const row = await db.query.categories.findFirst({
			where: and(
				eq(categories.id, input.id),
				inArray(
					categories.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		await db.delete(categories).where(eq(categories.id, row.id));
		return { id: row.id };
	});

const discountBody = z.object({
	name: z.string().min(1).max(80),
	code: z.string().min(2).max(30),
	type: z.enum(['percentage', 'fixed']),
	value: z.number().positive(),
	isActive: z.boolean().default(true),
});
const listDiscounts = api
	.route({ method: 'GET', path: '/discounts', tags: ['Discounts'] })
	.output(z.array(discountResult))
	.handler(async ({ context }) => {
		const { primaryBranch } = await authorize(
			context.headers,
			'discounts',
			'read',
		);
		return db
			.select()
			.from(discounts)
			.where(eq(discounts.restaurantId, primaryBranch.id));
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
		const { primaryBranch } = await authorize(
			context.headers,
			'discounts',
			'write',
		);
		const id = ulid();
		await db
			.insert(discounts)
			.values({
				id,
				restaurantId: primaryBranch.id,
				name: input.name,
				code: input.code.toUpperCase(),
				type: input.type,
				value: storedDiscountValue(input.type, input.value),
				isActive: input.isActive,
				usageCount: 0,
				createdAt: new Date(),
			});
		return { id };
	});
const updateDiscount = api
	.route({ method: 'PUT', path: '/discounts/{id}', tags: ['Discounts'] })
	.input(discountBody.extend({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const { primaryBranch } = await authorize(
			context.headers,
			'discounts',
			'write',
		);
		const row = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, primaryBranch.id),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		await db
			.update(discounts)
			.set({
				name: input.name,
				code: input.code.toUpperCase(),
				type: input.type,
				value: storedDiscountValue(input.type, input.value),
				isActive: input.isActive,
			})
			.where(eq(discounts.id, row.id));
		return { id: row.id };
	});
const deleteDiscount = api
	.route({ method: 'DELETE', path: '/discounts/{id}', tags: ['Discounts'] })
	.input(z.object({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const { primaryBranch } = await authorize(
			context.headers,
			'discounts',
			'write',
		);
		const row = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, primaryBranch.id),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		await db.delete(discounts).where(eq(discounts.id, row.id));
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
		const { primaryBranch } = await authorize(
			context.headers,
			'customers',
			'read',
		);
		return db
			.select()
			.from(customers)
			.where(eq(customers.restaurantId, primaryBranch.id));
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
		const { primaryBranch } = await authorize(
			context.headers,
			'customers',
			'write',
		);
		const id = ulid();
		await db
			.insert(customers)
			.values({
				id,
				restaurantId: primaryBranch.id,
				...input,
				orderCount: 0,
				totalSpentInCents: 0,
				createdAt: new Date(),
			});
		return { id };
	});
const updateCustomer = api
	.route({ method: 'PUT', path: '/customers/{id}', tags: ['Customers'] })
	.input(customerBody.extend({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const { primaryBranch } = await authorize(
			context.headers,
			'customers',
			'write',
		);
		const row = await db.query.customers.findFirst({
			where: and(
				eq(customers.id, input.id),
				eq(customers.restaurantId, primaryBranch.id),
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
		return { id: row.id };
	});
const deleteCustomer = api
	.route({ method: 'DELETE', path: '/customers/{id}', tags: ['Customers'] })
	.input(z.object({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const { primaryBranch } = await authorize(
			context.headers,
			'customers',
			'write',
		);
		const row = await db.query.customers.findFirst({
			where: and(
				eq(customers.id, input.id),
				eq(customers.restaurantId, primaryBranch.id),
			),
		});
		if (!row) throw new ORPCError('NOT_FOUND');
		await db.delete(customers).where(eq(customers.id, row.id));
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
		}),
	)
	.output(idResult)
	.handler(async ({ context, input }) => {
		const { restaurant } = await authorize(
			context.headers,
			'restaurant',
			'write',
		);
		await db
			.update(restaurants)
			.set({
				...input,
				logoUrl: input.logoUrl || null,
				coverUrl: input.coverUrl || null,
			})
			.where(eq(restaurants.id, restaurant.id));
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
		const { restaurant } = await authorize(
			context.headers,
			'branches',
			'write',
		);
		const id = ulid();
		await db
			.insert(restaurants)
			.values({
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
		return { id };
	});
const updateBranch = api
	.route({ method: 'PUT', path: '/branches/{id}', tags: ['Branches'] })
	.input(branchBody.extend({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const { restaurant } = await authorize(
			context.headers,
			'branches',
			'write',
		);
		const row = await db.query.restaurants.findFirst({
			where: and(
				eq(restaurants.id, input.id),
				eq(restaurants.parentRestaurantId, restaurant.id),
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
		return { id: row.id };
	});
const deleteBranch = api
	.route({ method: 'DELETE', path: '/branches/{id}', tags: ['Branches'] })
	.input(z.object({ id: z.string() }))
	.output(idResult)
	.handler(async ({ context, input }) => {
		const { restaurant } = await authorize(
			context.headers,
			'branches',
			'write',
		);
		const row = await db.query.restaurants.findFirst({
			where: and(
				eq(restaurants.id, input.id),
				eq(restaurants.parentRestaurantId, restaurant.id),
				eq(restaurants.isPrimary, false),
			),
		});
		if (!row)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Primary or root branches cannot be deleted',
			});
		await db.delete(restaurants).where(eq(restaurants.id, row.id));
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
