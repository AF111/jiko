import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { auth } from '#/auth/auth';
import { db } from '#/db';
import {
	categories,
	itemBranches,
	itemCategories,
	items,
	restaurantMembers,
	restaurants,
	variantGroups,
	variants,
} from '#/db/schema';
import { type LocalizedText, localizedText } from '#/lib/localized-text';
import { getLocale } from '#/paraglide/runtime';

const publicText = (value: LocalizedText) => localizedText(value, getLocale());

async function requireUser() {
	const session = await auth.api.getSession({ headers: getRequest().headers });
	if (!session?.user) throw new Error('Unauthorized');
	return session.user;
}

export const getSessionUser = createServerFn({ method: 'GET' }).handler(
	async () => {
		const session = await auth.api.getSession({
			headers: getRequest().headers,
		});
		return session?.user ?? null;
	},
);

const slugSchema = z
	.string()
	.trim()
	.min(2)
	.max(48)
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const getPublicRestaurant = createServerFn({ method: 'GET' })
	.validator(z.object({ slug: slugSchema }))
	.handler(async ({ data }) => {
		const restaurant = await db.query.restaurants.findFirst({
			where: and(
				eq(restaurants.slug, data.slug),
				isNull(restaurants.parentRestaurantId),
			),
		});
		if (!restaurant) return null;
		const branches = await db
			.select()
			.from(restaurants)
			.where(
				or(
					eq(restaurants.id, restaurant.id),
					eq(restaurants.parentRestaurantId, restaurant.id),
				),
			)
			.orderBy(asc(restaurants.name));
		const branch = branches.find((row) => row.isPrimary) ?? restaurant;
		return {
			...restaurant,
			description: publicText(restaurant.description),
			address: branch?.address || restaurant.address,
			phone: branch?.phone || restaurant.phone,
			email: branch?.email || restaurant.email,
			primaryBranchSlug: branch?.slug ?? restaurant.slug,
			branches,
		};
	});

export const getPublicMenu = createServerFn({ method: 'GET' })
	.validator(z.object({ slug: slugSchema, branch: slugSchema.optional() }))
	.handler(async ({ data }) => {
		const restaurant = await db.query.restaurants.findFirst({
			where: and(
				eq(restaurants.slug, data.slug),
				isNull(restaurants.parentRestaurantId),
			),
		});
		if (!restaurant) return null;
		const branchRows = await db
			.select()
			.from(restaurants)
			.where(
				or(
					eq(restaurants.id, restaurant.id),
					eq(restaurants.parentRestaurantId, restaurant.id),
				),
			)
			.orderBy(asc(restaurants.name));
		const branch =
			branchRows.find((row) => row.slug === data.branch) ??
			branchRows.find((row) => row.isPrimary) ??
			branchRows[0];
		if (!branch) return null;
		const categoryRows = await db
			.select()
			.from(categories)
			.where(
				inArray(
					categories.restaurantId,
					branchRows.map((branch) => branch.id),
				),
			)
			.orderBy(asc(categories.sortOrder), asc(categories.name));
		const assignments = await db
			.select()
			.from(itemBranches)
			.where(eq(itemBranches.restaurantId, branch.id));
		const itemRows = assignments.length
			? await db
					.select()
					.from(items)
					.where(
						and(
							inArray(
								items.id,
								assignments.map((row) => row.itemId),
							),
							eq(items.isVisible, true),
						),
					)
			: await db
					.select()
					.from(items)
					.where(
						and(eq(items.restaurantId, branch.id), eq(items.isVisible, true)),
					)
					.orderBy(asc(items.sortOrder), asc(items.name));
		const itemIds = itemRows.map((item) => item.id);
		const [categoryAssignments, groupRows, variantRows] = itemIds.length
			? await Promise.all([
					db
						.select()
						.from(itemCategories)
						.where(inArray(itemCategories.itemId, itemIds)),
					db
						.select()
						.from(variantGroups)
						.where(inArray(variantGroups.itemId, itemIds))
						.orderBy(asc(variantGroups.sortOrder)),
					db
						.select()
						.from(variants)
						.where(
							and(
								inArray(variants.itemId, itemIds),
								eq(variants.isAvailable, true),
							),
						),
				])
			: [[], [], []];
		return {
			restaurant: {
				...restaurant,
				description: publicText(restaurant.description),
			},
			branches: branchRows,
			branch,
			categories: categoryRows.map((category) => ({
				...category,
				name: publicText(category.name),
			})),
			items: itemRows.map((item) => ({
				...item,
				name: publicText(item.name),
				description: publicText(item.description),
			})),
			categoryAssignments,
			variantGroups: groupRows.map((group) => ({
				...group,
				name: publicText(group.name),
			})),
			variants: variantRows.map((variant) => ({
				...variant,
				name: publicText(variant.name),
			})),
		};
	});

export const getDashboard = createServerFn({ method: 'GET' }).handler(
	async () => {
		const user = await requireUser();
		let restaurant = await db.query.restaurants.findFirst({
			where: and(
				eq(restaurants.ownerId, user.id),
				isNull(restaurants.parentRestaurantId),
			),
		});
		let role: 'cashier' | 'sales_manager' | 'admin' | 'super_admin' =
			'super_admin';
		if (!restaurant) {
			const membership = await db.query.restaurantMembers.findFirst({
				where: eq(restaurantMembers.userId, user.id),
			});
			if (membership) {
				restaurant = await db.query.restaurants.findFirst({
					where: and(
						eq(restaurants.id, membership.restaurantId),
						isNull(restaurants.parentRestaurantId),
					),
				});
				role = membership.role;
			}
		}
		if (!restaurant)
			return { user, restaurant: null, role: null, categories: [], items: [] };

		const categoryRows = await db
			.select()
			.from(categories)
			.where(eq(categories.restaurantId, restaurant.id))
			.orderBy(asc(categories.sortOrder), asc(categories.name));
		const itemRows = await db
			.select()
			.from(items)
			.where(eq(items.restaurantId, restaurant.id))
			.orderBy(asc(items.sortOrder), asc(items.name));
		return {
			user,
			restaurant,
			role,
			categories: categoryRows,
			items: itemRows,
		};
	},
);
