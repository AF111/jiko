import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import { os } from '@orpc/server';
import { z } from 'zod';
import { ulid } from 'ulidx';
import slugify from '@sindresorhus/slugify';
import { auth } from '#/auth/auth';
import { db } from '#/db';
import { users } from '#/db/auth-schema';
import {
	apiPermissions,
	inventoryValues,
	permissionsForRole,
	staffRoles,
	storedDiscountValue,
	toMinorUnits,
	type Permission,
	type StaffRole,
} from '#/lib/business-rules';
import { localizedTextInput } from '#/lib/localized-text';
import {
	categories,
	customers,
	discounts,
	itemCategories,
	items,
	variants,
	variantGroups,
	itemBranches,
	restaurants,
	restaurantMembers,
} from '#/db/schema';

type ORPCContext = { headers: Headers };
const procedure = os.$context<ORPCContext>();
const apiAccessSchema = z.enum(['none', 'read', 'read_write']);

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

async function requireUser(headers: Headers) {
	const session = await auth.api.getSession({ headers });
	if (!session?.user) throw new Error('Unauthorized');
	return session.user;
}

async function requireWorkspace(headers: Headers) {
	const user = await requireUser(headers);
	let business = await db.query.restaurants.findFirst({
		where: and(
			eq(restaurants.ownerId, user.id),
			isNull(restaurants.parentRestaurantId),
		),
	});
	let role: StaffRole = 'super_admin';
	if (!business) {
		const membership = await db.query.restaurantMembers.findFirst({
			where: eq(restaurantMembers.userId, user.id),
		});
		if (membership) {
			business = await db.query.restaurants.findFirst({
				where: and(
					eq(restaurants.id, membership.restaurantId),
					isNull(restaurants.parentRestaurantId),
				),
			});
			role = membership.role;
		}
	}
	if (!business) {
		throw new Error('Create your restaurant first');
	}
	const branches = await db
		.select()
		.from(restaurants)
		.where(
			or(
				eq(restaurants.id, business.id),
				eq(restaurants.parentRestaurantId, business.id),
			),
		)
		.orderBy(asc(restaurants.name));
	const primaryBranch =
		branches.find((branch) => branch.isPrimary) ?? branches[0];
	if (!primaryBranch) throw new Error('Create a branch first');
	return {
		user,
		business,
		branches,
		primaryBranch,
		role,
		permissions: permissionsForRole(role),
	};
}

async function requirePermission(headers: Headers, permission: Permission) {
	const workspace = await requireWorkspace(headers);
	if (!workspace.permissions.includes(permission))
		throw new Error('You do not have permission to perform this action');
	return workspace;
}

async function dashboardData(headers: Headers) {
	const { business, branches, primaryBranch, role, permissions } =
		await requireWorkspace(headers);
	const branchIds = branches.map((branch) => branch.id);
	const [
		categoryRows,
		itemRows,
		categoryAssignmentRows,
		groupRows,
		variantRows,
		discountRows,
		customerRows,
	] = await Promise.all([
		db
			.select()
			.from(categories)
			.where(inArray(categories.restaurantId, branchIds))
			.orderBy(asc(categories.sortOrder), asc(categories.name)),
		db
			.select()
			.from(items)
			.where(inArray(items.restaurantId, branchIds))
			.orderBy(asc(items.sortOrder), asc(items.name)),
		db.select().from(itemCategories),
		db
			.select()
			.from(variantGroups)
			.where(inArray(variantGroups.restaurantId, branchIds))
			.orderBy(asc(variantGroups.sortOrder), asc(variantGroups.name)),
		db
			.select()
			.from(variants)
			.where(inArray(variants.restaurantId, branchIds))
			.orderBy(asc(variants.name)),
		db
			.select()
			.from(discounts)
			.where(inArray(discounts.restaurantId, branchIds))
			.orderBy(asc(discounts.name)),
		db
			.select()
			.from(customers)
			.where(inArray(customers.restaurantId, branchIds))
			.orderBy(asc(customers.name)),
	]);
	return {
		restaurant: business,
		role,
		permissions,
		branches,
		primaryBranch,
		categories: categoryRows,
		items: itemRows,
		categoryAssignments: categoryAssignmentRows.filter((row) =>
			itemRows.some((item) => item.id === row.itemId),
		),
		variantGroups: groupRows,
		variants: variantRows,
		discounts: discountRows,
		customers: customerRows,
	};
}

export const overview = procedure.handler(({ context }) =>
	dashboardData(context.headers),
);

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
			isPrimary: true,
		};
		await db.insert(restaurants).values(restaurant);
		await db.insert(restaurantMembers).values({
			id: ulid(),
			restaurantId: restaurant.id,
			userId: user.id,
			role: 'super_admin',
		});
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

export const createCategory = procedure
	.input(
		z.object({
			name: localizedTextInput(60),
			imageUrl: z.string().url().or(z.literal('')),
		}),
	)
	.handler(async ({ context, input }) => {
		const { primaryBranch } = await requirePermission(
			context.headers,
			'catalog',
		);
		const existingCategories = await db
			.select({ code: categories.code })
			.from(categories)
			.where(eq(categories.restaurantId, primaryBranch.id));
		const category = {
			id: ulid(),
			restaurantId: primaryBranch.id,
			name: input.name,
			code: nextEntityCode(
				'CAT',
				existingCategories.map((row) => row.code),
			),
			slug: await uniqueSlug(input.name.en, async (slug) =>
				Boolean(
					await db.query.categories.findFirst({
						where: and(
							eq(categories.restaurantId, primaryBranch.id),
							eq(categories.slug, slug),
						),
					}),
				),
			),
			imageUrl: input.imageUrl || null,
			sortOrder: 0,
		};
		await db.insert(categories).values(category);
		return category;
	});

export const updateCategory = procedure
	.input(
		z.object({
			id: z.string(),
			name: localizedTextInput(60),
			imageUrl: z.string().url().or(z.literal('')),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branches } = await requirePermission(context.headers, 'catalog');
		const row = await db.query.categories.findFirst({
			where: and(
				eq(categories.id, input.id),
				inArray(
					categories.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
		if (!row) throw new Error('Category not found');
		await db
			.update(categories)
			.set({ name: input.name, imageUrl: input.imageUrl || null })
			.where(eq(categories.id, row.id));
		return { ...row, ...input };
	});

export const deleteCategory = procedure
	.input(z.object({ id: z.string() }))
	.handler(async ({ context, input }) => {
		const { branches } = await requirePermission(context.headers, 'catalog');
		const row = await db.query.categories.findFirst({
			where: and(
				eq(categories.id, input.id),
				inArray(
					categories.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
		if (!row) throw new Error('Category not found');
		await db
			.update(items)
			.set({ categoryId: null })
			.where(eq(items.categoryId, row.id));
		await db.delete(categories).where(eq(categories.id, row.id));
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
			stock: z.number().int().min(0),
			trackInventory: z.boolean(),
			onlineOrderingEnabled: z.boolean(),
			isVisible: z.boolean(),
			isOutOfStock: z.boolean(),
			branchIds: z.array(z.string()).min(1),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branches, primaryBranch } = await requirePermission(
			context.headers,
			'catalog',
		);
		const allowedBranchIds = new Set(branches.map((branch) => branch.id));
		if (input.branchIds.some((id) => !allowedBranchIds.has(id)))
			throw new Error('Invalid branch assignment');
		const validCategories = input.categoryIds.length
			? await db
					.select()
					.from(categories)
					.where(
						and(
							inArray(categories.id, input.categoryIds),
							inArray(
								categories.restaurantId,
								branches.map((branch) => branch.id),
							),
						),
					)
			: [];
		if (validCategories.length !== new Set(input.categoryIds).size)
			throw new Error('One or more categories are invalid');
		const itemId = ulid();
		await db.insert(items).values({
			id: itemId,
			restaurantId: primaryBranch.id,
			categoryId: validCategories[0]?.id ?? null,
			name: input.name,
			slug: await uniqueSlug(input.name.en, async (slug) =>
				Boolean(
					await db.query.items.findFirst({
						where: and(
							eq(items.restaurantId, primaryBranch.id),
							eq(items.slug, slug),
						),
					}),
				),
			),
			description: input.description,
			costPrice: toMinorUnits(input.costPrice),
			salePrice: toMinorUnits(input.salePrice),
			imageUrl: input.imageUrl || null,
			stock: inventoryValues(input.trackInventory, input.stock).stock,
			trackInventory: input.trackInventory,
			onlineOrderingEnabled: input.onlineOrderingEnabled,
			isVisible: input.isVisible,
			isOutOfStock: inventoryValues(
				input.trackInventory,
				input.stock,
				input.isOutOfStock,
			).isOutOfStock,
		});
		if (validCategories.length)
			await db.insert(itemCategories).values(
				validCategories.map((category) => ({
					id: ulid(),
					itemId,
					categoryId: category.id,
				})),
			);
		await db.insert(itemBranches).values(
			input.branchIds.map((restaurantId) => ({
				id: ulid(),
				itemId,
				restaurantId,
				trackInventory: input.trackInventory,
				stock: inventoryValues(input.trackInventory, input.stock).stock,
			})),
		);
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
			trackInventory: z.boolean(),
			onlineOrderingEnabled: z.boolean(),
			isVisible: z.boolean(),
			isOutOfStock: z.boolean(),
			branchIds: z.array(z.string()).min(1),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branches } = await requirePermission(context.headers, 'catalog');
		const branchIds = branches.map((branch) => branch.id);
		const item = await db.query.items.findFirst({
			where: and(
				eq(items.id, input.id),
				inArray(items.restaurantId, branchIds),
			),
		});
		if (!item) throw new Error('Item not found');
		if (input.branchIds.some((id) => !branchIds.includes(id)))
			throw new Error('Invalid branch assignment');
		const validCategories = input.categoryIds.length
			? await db
					.select()
					.from(categories)
					.where(
						and(
							inArray(categories.id, input.categoryIds),
							inArray(categories.restaurantId, branchIds),
						),
					)
			: [];
		if (validCategories.length !== new Set(input.categoryIds).size)
			throw new Error('One or more categories are invalid');
		await db
			.update(items)
			.set({
				categoryId: validCategories[0]?.id ?? null,
				name: input.name,
				description: input.description,
				costPrice: toMinorUnits(input.costPrice),
				salePrice: toMinorUnits(input.salePrice),
				imageUrl: input.imageUrl || null,
				trackInventory: input.trackInventory,
				onlineOrderingEnabled: input.onlineOrderingEnabled,
				isVisible: input.isVisible,
				isOutOfStock: inventoryValues(
					input.trackInventory,
					item.stock,
					input.isOutOfStock,
				).isOutOfStock,
			})
			.where(eq(items.id, item.id));
		await db.delete(itemCategories).where(eq(itemCategories.itemId, item.id));
		if (validCategories.length)
			await db.insert(itemCategories).values(
				validCategories.map((category) => ({
					id: ulid(),
					itemId: item.id,
					categoryId: category.id,
				})),
			);
		await db.delete(itemBranches).where(eq(itemBranches.itemId, item.id));
		await db.insert(itemBranches).values(
			input.branchIds.map((restaurantId) => ({
				id: ulid(),
				itemId: item.id,
				restaurantId,
				trackInventory: input.trackInventory,
				stock: inventoryValues(input.trackInventory, item.stock).stock,
			})),
		);
		return { id: item.id };
	});

export const deleteItem = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { branches } = await requirePermission(context.headers, 'catalog');
		const item = await db.query.items.findFirst({
			where: and(
				eq(items.id, input.id),
				inArray(
					items.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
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
		const { branches, primaryBranch } = await requirePermission(
			context.headers,
			'catalog',
		);
		const item = await db.query.items.findFirst({
			where: and(
				eq(items.id, input.itemId),
				inArray(
					items.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
		if (!item) throw new Error('Item not found');
		const group = {
			id: ulid(),
			restaurantId: primaryBranch.id,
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
		const { branches } = await requirePermission(context.headers, 'catalog');
		const group = await db.query.variantGroups.findFirst({
			where: and(
				eq(variantGroups.id, input.id),
				inArray(
					variantGroups.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
		if (!group) throw new Error('Variant group not found');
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
		const { branches } = await requirePermission(context.headers, 'catalog');
		const group = await db.query.variantGroups.findFirst({
			where: and(
				eq(variantGroups.id, input.id),
				inArray(
					variantGroups.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
		if (!group) throw new Error('Variant group not found');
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
		const { branches, primaryBranch } = await requirePermission(
			context.headers,
			'catalog',
		);
		const item = await db.query.items.findFirst({
			where: and(
				eq(items.id, input.itemId),
				inArray(
					items.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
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
			restaurantId: primaryBranch.id,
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
		const { branches } = await requirePermission(context.headers, 'catalog');
		const variant = await db.query.variants.findFirst({
			where: and(
				eq(variants.id, input.id),
				inArray(
					variants.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
		if (!variant) throw new Error('Variant not found');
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
		const { branches } = await requirePermission(context.headers, 'catalog');
		const variant = await db.query.variants.findFirst({
			where: and(
				eq(variants.id, input.id),
				inArray(
					variants.restaurantId,
					branches.map((branch) => branch.id),
				),
			),
		});
		if (!variant) throw new Error('Variant not found');
		await db.delete(variants).where(eq(variants.id, variant.id));
		return { id: variant.id };
	});

export const toggleItem = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { primaryBranch: restaurant } = await requirePermission(
			context.headers,
			'catalog',
		);
		const item = await db.query.items.findFirst({
			where: and(eq(items.id, input.id), eq(items.restaurantId, restaurant.id)),
		});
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
		const { primaryBranch: restaurant } = await requirePermission(
			context.headers,
			'catalog',
		);
		const variant = await db.query.variants.findFirst({
			where: and(
				eq(variants.id, input.id),
				eq(variants.restaurantId, restaurant.id),
			),
		});
		if (!variant) throw new Error('Variant not found');
		const stock = Math.max(0, variant.stock + input.adjustment);
		await db.update(variants).set({ stock }).where(eq(variants.id, variant.id));
		await db
			.update(items)
			.set({ stock })
			.where(
				and(
					eq(items.id, variant.itemId),
					eq(items.restaurantId, restaurant.id),
				),
			);
		return { id: variant.id, stock };
	});

export const listDiscounts = procedure.handler(async ({ context }) => {
	const { primaryBranch: restaurant } = await requirePermission(
		context.headers,
		'discounts',
	);
	return db
		.select()
		.from(discounts)
		.where(eq(discounts.restaurantId, restaurant.id))
		.orderBy(asc(discounts.name));
});

export const createDiscount = procedure
	.input(
		z.object({
			name: z.string().trim().min(1).max(80),
			code: z
				.string()
				.trim()
				.min(2)
				.max(30)
				.transform((value) => value.toUpperCase()),
			type: z.enum(['percentage', 'fixed']),
			value: z.number().positive(),
		}),
	)
	.handler(async ({ context, input }) => {
		const { primaryBranch: restaurant } = await requirePermission(
			context.headers,
			'discounts',
		);
		const row = {
			id: ulid(),
			restaurantId: restaurant.id,
			name: input.name,
			code: input.code,
			type: input.type,
			value: storedDiscountValue(input.type, input.value),
			isActive: true,
			usageCount: 0,
			createdAt: new Date(),
		} as const;
		await db.insert(discounts).values(row);
		return row;
	});

export const toggleDiscount = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { primaryBranch: restaurant } = await requirePermission(
			context.headers,
			'discounts',
		);
		const discount = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, restaurant.id),
			),
		});
		if (!discount) throw new Error('Discount not found');
		await db
			.update(discounts)
			.set({ isActive: !discount.isActive })
			.where(eq(discounts.id, discount.id));
		return { id: discount.id, isActive: !discount.isActive };
	});

export const updateDiscount = procedure
	.input(
		z.object({
			id: z.string().min(1),
			name: z.string().trim().min(1).max(80),
			code: z
				.string()
				.trim()
				.min(2)
				.max(30)
				.transform((value) => value.toUpperCase()),
			type: z.enum(['percentage', 'fixed']),
			value: z.number().positive(),
		}),
	)
	.handler(async ({ context, input }) => {
		const { primaryBranch: restaurant } = await requirePermission(
			context.headers,
			'discounts',
		);
		const discount = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, restaurant.id),
			),
		});
		if (!discount) throw new Error('Discount not found');
		await db
			.update(discounts)
			.set({
				name: input.name,
				code: input.code,
				type: input.type,
				value: storedDiscountValue(input.type, input.value),
			})
			.where(eq(discounts.id, discount.id));
		return { id: discount.id };
	});

export const deleteDiscount = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { primaryBranch: restaurant } = await requirePermission(
			context.headers,
			'discounts',
		);
		const discount = await db.query.discounts.findFirst({
			where: and(
				eq(discounts.id, input.id),
				eq(discounts.restaurantId, restaurant.id),
			),
		});
		if (!discount) throw new Error('Discount not found');
		await db.delete(discounts).where(eq(discounts.id, discount.id));
		return { id: discount.id };
	});

export const listCustomers = procedure.handler(async ({ context }) => {
	const { primaryBranch: restaurant } = await requirePermission(
		context.headers,
		'customers',
	);
	return db
		.select()
		.from(customers)
		.where(eq(customers.restaurantId, restaurant.id))
		.orderBy(asc(customers.name));
});

export const createCustomer = procedure
	.input(
		z.object({
			name: z.string().trim().min(1).max(100),
			email: z.string().trim().email().or(z.literal('')),
			phone: z.string().trim().max(40),
			notes: z.string().trim().max(500),
		}),
	)
	.handler(async ({ context, input }) => {
		const { primaryBranch: restaurant } = await requirePermission(
			context.headers,
			'customers',
		);
		const row = {
			id: ulid(),
			restaurantId: restaurant.id,
			...input,
			orderCount: 0,
			totalSpentInCents: 0,
			createdAt: new Date(),
		};
		await db.insert(customers).values(row);
		return row;
	});

export const updateCustomer = procedure
	.input(
		z.object({
			id: z.string().min(1),
			name: z.string().trim().min(1).max(100),
			email: z.string().trim().email().or(z.literal('')),
			phone: z.string().trim().max(40),
			notes: z.string().trim().max(500),
		}),
	)
	.handler(async ({ context, input }) => {
		const { primaryBranch: restaurant } = await requirePermission(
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
		await db
			.update(customers)
			.set({
				name: input.name,
				email: input.email,
				phone: input.phone,
				notes: input.notes,
			})
			.where(eq(customers.id, customer.id));
		return { id: customer.id };
	});

export const deleteCustomer = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { primaryBranch: restaurant } = await requirePermission(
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
		await db.delete(customers).where(eq(customers.id, customer.id));
		return { id: customer.id };
	});

export const profile = procedure.handler(async ({ context }) => {
	const workspace = await requireWorkspace(context.headers);
	return {
		user: workspace.user,
		role: workspace.role,
		permissions: workspace.permissions,
		restaurant: workspace.business,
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

export const listStaff = procedure.handler(async ({ context }) => {
	const { business } = await requirePermission(context.headers, 'staff');
	return db
		.select({
			id: restaurantMembers.id,
			userId: users.id,
			name: users.name,
			email: users.email,
			image: users.image,
			role: restaurantMembers.role,
			createdAt: restaurantMembers.createdAt,
		})
		.from(restaurantMembers)
		.innerJoin(users, eq(users.id, restaurantMembers.userId))
		.where(eq(restaurantMembers.restaurantId, business.id))
		.orderBy(asc(users.name));
});

export const createStaff = procedure
	.input(
		z.object({
			name: z.string().trim().min(2).max(100),
			email: z
				.string()
				.trim()
				.email()
				.transform((value) => value.toLowerCase()),
			role: z.enum(staffRoles),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business, user } = await requirePermission(
			context.headers,
			'staff',
		);
		if (input.role === 'super_admin')
			throw new Error('There can only be one super admin');
		let staffUser = await db.query.users.findFirst({
			where: eq(users.email, input.email),
		});
		if (!staffUser) {
			staffUser = {
				id: ulid(),
				name: input.name,
				email: input.email,
				emailVerified: false,
				image: null,
				createdAt: new Date(),
				updatedAt: new Date(),
			};
			await db.insert(users).values(staffUser);
		}
		const existing = await db.query.restaurantMembers.findFirst({
			where: and(
				eq(restaurantMembers.restaurantId, business.id),
				eq(restaurantMembers.userId, staffUser.id),
			),
		});
		if (existing)
			throw new Error('This user already belongs to the restaurant');
		const membership = {
			id: ulid(),
			restaurantId: business.id,
			userId: staffUser.id,
			role: input.role,
			createdAt: new Date(),
		};
		await db.insert(restaurantMembers).values(membership);
		return { ...membership, invitedBy: user.id };
	});

export const updateStaff = procedure
	.input(z.object({ id: z.string().min(1), role: z.enum(staffRoles) }))
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'staff');
		const member = await db.query.restaurantMembers.findFirst({
			where: and(
				eq(restaurantMembers.id, input.id),
				eq(restaurantMembers.restaurantId, business.id),
			),
		});
		if (!member) throw new Error('Staff member not found');
		if (member.role === 'super_admin' || input.role === 'super_admin')
			throw new Error('The super admin role cannot be reassigned');
		await db
			.update(restaurantMembers)
			.set({ role: input.role })
			.where(eq(restaurantMembers.id, member.id));
		return { id: member.id };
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
		if (!member) throw new Error('Staff member not found');
		if (member.userId === user.id || member.role === 'super_admin')
			throw new Error('The super admin cannot be removed');
		await db
			.delete(restaurantMembers)
			.where(eq(restaurantMembers.id, member.id));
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
});

export const listApiKeys = procedure.handler(async ({ context }) => {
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
	return result.apiKeys.filter((key) => {
		const metadata = key.metadata as { restaurantId?: string } | null;
		return metadata?.restaurantId === business.id;
	});
});

export const createApiKey = procedure
	.input(apiKeyInput)
	.handler(async ({ context, input }) => {
		const { business, user } = await requirePermission(
			context.headers,
			'staff',
		);
		if (Object.values(input.access).every((access) => access === 'none'))
			throw new Error('Select at least one API resource');
		return auth.api.createApiKey({
			body: {
				configId: 'restaurant-api',
				name: input.name,
				expiresIn: input.expiresIn,
				userId: user.id,
				prefix: 'jiko_',
				metadata: { restaurantId: business.id },
				permissions: apiPermissions(input.access),
				rateLimitEnabled: true,
				rateLimitTimeWindow: 60_000,
				rateLimitMax: 120,
			},
		});
	});

export const updateApiKey = procedure
	.input(apiKeyInput.extend({ id: z.string().min(1), enabled: z.boolean() }))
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
				(row.metadata as { restaurantId?: string } | null)?.restaurantId ===
					business.id,
		);
		if (!key) throw new Error('API key not found');
		return auth.api.updateApiKey({
			body: {
				configId: 'restaurant-api',
				keyId: key.id,
				userId: user.id,
				name: input.name,
				enabled: input.enabled,
				expiresIn: input.expiresIn,
				permissions: apiPermissions(input.access),
				metadata: { restaurantId: business.id },
			},
		});
	});

export const deleteApiKey = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'staff');
		const keys = await auth.api.listApiKeys({
			headers: context.headers,
			query: { configId: 'restaurant-api', limit: 100 },
		});
		const key = keys.apiKeys.find(
			(row) =>
				row.id === input.id &&
				(row.metadata as { restaurantId?: string } | null)?.restaurantId ===
					business.id,
		);
		if (!key) throw new Error('API key not found');
		return auth.api.deleteApiKey({
			headers: context.headers,
			body: { configId: 'restaurant-api', keyId: key.id },
		});
	});

export const restaurantSettings = procedure.handler(async ({ context }) => {
	const { business, branches, primaryBranch, permissions } =
		await requirePermission(context.headers, 'settings');
	return {
		restaurant: {
			...business,
			defaultCurrency: business.currency,
			trackInventoryByDefault: business.trackInventory,
		},
		branches,
		primaryBranch,
		permissions,
	};
});

export const updateRestaurant = procedure
	.input(
		z.object({
			name: z.string(),
			description: localizedTextInput(4000, { englishRequired: false }),
			logoUrl: z.string(),
			coverUrl: z.string(),
			website: z.string(),
			trackInventoryByDefault: z.boolean(),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'settings');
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
				trackInventoryByDefault: z.boolean(),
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
		await db
			.update(restaurants)
			.set({
				name: values.name,
				description: values.description,
				logoUrl: values.logoUrl || null,
				coverUrl: values.coverUrl || null,
				website: values.website,
				currency: 'USD',
				trackInventory: values.trackInventoryByDefault,
			})
			.where(eq(restaurants.id, business.id));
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
		const { user, business, branches } = await requirePermission(
			context.headers,
			'settings',
		);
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
			isPrimary: branches.length === 0,
		};
		await db.insert(restaurants).values(row);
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
		const { business } = await requirePermission(context.headers, 'settings');
		const branch = await db.query.restaurants.findFirst({
			where: and(
				eq(restaurants.id, input.id),
				or(
					eq(restaurants.id, business.id),
					eq(restaurants.parentRestaurantId, business.id),
				),
			),
		});
		if (!branch) throw new Error('Branch not found');
		await db
			.update(restaurants)
			.set(input)
			.where(eq(restaurants.id, branch.id));
		return { id: branch.id };
	});

export const setPrimaryBranch = procedure
	.input(z.object({ id: z.string() }))
	.handler(async ({ context, input }) => {
		const { business } = await requirePermission(context.headers, 'settings');
		const branch = await db.query.restaurants.findFirst({
			where: and(
				eq(restaurants.id, input.id),
				or(
					eq(restaurants.id, business.id),
					eq(restaurants.parentRestaurantId, business.id),
				),
			),
		});
		if (!branch) throw new Error('Branch not found');
		await db
			.update(restaurants)
			.set({ isPrimary: false })
			.where(
				or(
					eq(restaurants.id, business.id),
					eq(restaurants.parentRestaurantId, business.id),
				),
			);
		await db
			.update(restaurants)
			.set({ isPrimary: true })
			.where(eq(restaurants.id, branch.id));
		return { id: branch.id };
	});

export const adminRouter = {
	setupRestaurant,
	overview,
	inventory,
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
	createDiscount,
	updateDiscount,
	deleteDiscount,
	toggleDiscount,
	listCustomers,
	createCustomer,
	updateCustomer,
	deleteCustomer,
	profile,
	updateProfile,
	listStaff,
	createStaff,
	updateStaff,
	deleteStaff,
	listApiKeys,
	createApiKey,
	updateApiKey,
	deleteApiKey,
	restaurantSettings,
	updateRestaurant,
	createBranch,
	updateBranch,
	setPrimaryBranch,
};
