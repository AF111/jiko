import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { auth } from '#/auth/auth';
import { db } from '#/db';
import {
	categories,
	diningFloors,
	diningTables,
	itemBranches,
	itemCategories,
	items,
	restaurantHelpChannels,
	restaurantMembers,
	restaurants,
	variantGroups,
	variants,
} from '#/db/schema';
import { type LocalizedText, localizedText } from '#/lib/localized-text';
import { nextOpeningAt } from '#/lib/customer-ordering-policy';
import { helpChannelHref } from '#/lib/help-channels';
import { openingStateAt } from '#/lib/opening-hours';
import { paymentGatewayRegistry } from '#/lib/payment-gateways';
import {
	effectivePaymentMethods,
	paymentConfigurationsForMethod,
} from '#/lib/payment-settings.server';
import { normalizeStorefrontStyle } from '#/lib/storefront-style';
import {
	DEFAULT_STOREFRONT_ACCENT_COLOR,
	DEFAULT_STOREFRONT_BRAND_COLOR,
	normalizeStorefrontColor,
} from '#/lib/storefront-theme';
import { getLocale } from '#/paraglide/runtime';
import { NO_BRANCH_ACCESS_MESSAGE, requireWorkspace } from '#/orpc/workspace';

const publicText = (value: LocalizedText) => localizedText(value, getLocale());
const publicBranch = (
	branch: typeof restaurants.$inferSelect,
	timeSettings: Pick<
		typeof restaurants.$inferSelect,
		'timeZone' | 'timeFormat'
	>,
) => ({
	id: branch.id,
	name: branch.name,
	slug: branch.slug,
	address: branch.address,
	phone: branch.phone,
	email: branch.email,
	isPrimary: branch.isPrimary,
	openingHours: branch.openingHours,
	timeZone: timeSettings.timeZone,
	timeFormat: timeSettings.timeFormat,
});

async function requireUser() {
	const session = await auth.api.getSession({ headers: getRequest().headers });
	if (!session?.user) throw new Error('Unauthorized');
	if (session.session.posLocked) {
		throw new Error(
			'This session is locked to the POS. Enter your PIN at the POS to restore backoffice access.',
		);
	}
	return session.user;
}

export const getSessionUser = createServerFn({ method: 'GET' }).handler(
	async () => {
		setResponseHeader('Cache-Control', 'private, no-store, max-age=0');
		setResponseHeader('Vary', 'Cookie');
		const session = await auth.api.getSession({
			headers: getRequest().headers,
		});
		return session
			? {
					...session.user,
					posLocked: Boolean(session.session.posLocked),
				}
			: null;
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
		if (!restaurant?.isPublished) return null;
		const [branches, helpChannels] = await Promise.all([
			db
				.select()
				.from(restaurants)
				.where(
					and(
						eq(restaurants.isPublished, true),
						isNull(restaurants.disabledAt),
						or(
							eq(restaurants.id, restaurant.id),
							eq(restaurants.parentRestaurantId, restaurant.id),
						),
					),
				)
				.orderBy(asc(restaurants.name)),
			db
				.select()
				.from(restaurantHelpChannels)
				.where(
					and(
						eq(restaurantHelpChannels.restaurantId, restaurant.id),
						eq(restaurantHelpChannels.enabled, true),
					),
				)
				.orderBy(
					asc(restaurantHelpChannels.sortOrder),
					asc(restaurantHelpChannels.id),
				),
		]);
		const branch = branches.find((row) => row.isPrimary) ?? restaurant;
		return {
			id: restaurant.id,
			name: restaurant.name,
			slug: restaurant.slug,
			description: publicText(restaurant.description),
			currency: restaurant.currency,
			logoUrl: restaurant.logoUrl,
			coverUrl: restaurant.coverUrl,
			website: restaurant.website,
			address: branch?.address || restaurant.address,
			phone: branch?.phone || restaurant.phone,
			email: branch?.email || restaurant.email,
			storefrontStyle: normalizeStorefrontStyle(restaurant.storefrontStyle),
			storefrontBrandColor: normalizeStorefrontColor(
				restaurant.storefrontBrandColor,
				DEFAULT_STOREFRONT_BRAND_COLOR,
			),
			storefrontAccentColor: normalizeStorefrontColor(
				restaurant.storefrontAccentColor,
				DEFAULT_STOREFRONT_ACCENT_COLOR,
			),
			primaryBranchSlug: branch?.slug ?? restaurant.slug,
			primaryBranch: publicBranch(branch, restaurant),
			branches: branches.map((row) => publicBranch(row, restaurant)),
			helpChannels: helpChannels.map((channel) => ({
				id: channel.id,
				type: channel.type,
				label: channel.label,
				value: channel.value,
				href: helpChannelHref(channel),
			})),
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
		if (!restaurant?.isPublished) return null;
		const branchRows = await db
			.select()
			.from(restaurants)
			.where(
				and(
					eq(restaurants.isPublished, true),
					isNull(restaurants.disabledAt),
					or(
						eq(restaurants.id, restaurant.id),
						eq(restaurants.parentRestaurantId, restaurant.id),
					),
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
		const assignmentsByItem = new Map(
			assignments.map((assignment) => [assignment.itemId, assignment]),
		);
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
		const [floors, tables] = await Promise.all([
			db
				.select()
				.from(diningFloors)
				.where(eq(diningFloors.restaurantId, branch.id))
				.orderBy(asc(diningFloors.sortOrder), asc(diningFloors.name)),
			db
				.select()
				.from(diningTables)
				.where(
					and(
						eq(diningTables.restaurantId, branch.id),
						eq(diningTables.isActive, true),
					),
				)
				.orderBy(asc(diningTables.sortOrder), asc(diningTables.name)),
		]);
		const openState = openingStateAt(branch.openingHours, restaurant.timeZone);
		const paymentConfigurations = await effectivePaymentMethods(
			restaurant.id,
			branch.id,
		);
		const paymentMethods = paymentConfigurations.flatMap((method) =>
			paymentConfigurationsForMethod(method).flatMap((candidate) => {
				const resolved = paymentGatewayRegistry.resolve(
					[candidate.configuration],
					'online',
				)[0];
				return resolved?.available
					? [
							{
								provider: resolved.provider,
								label: resolved.label,
								kind: resolved.kind,
								settlement: resolved.settlement,
								accountId: candidate.accountId,
								accountLabel: candidate.accountLabel,
							},
						]
					: [];
			}),
		);
		return {
			restaurant: {
				id: restaurant.id,
				name: restaurant.name,
				slug: restaurant.slug,
				description: publicText(restaurant.description),
				currency: restaurant.currency,
				logoUrl: restaurant.logoUrl,
				storefrontStyle: normalizeStorefrontStyle(restaurant.storefrontStyle),
			},
			branches: branchRows.map((row) => publicBranch(row, restaurant)),
			branch: {
				...publicBranch(branch, restaurant),
				openState,
			},
			ordering: {
				isOpen: openState.isOpen,
				nextOpeningAt: openState.isOpen
					? null
					: nextOpeningAt(branch.openingHours, restaurant.timeZone),
				paymentMethods,
			},
			categories: categoryRows.map((category) => ({
				id: category.id,
				name: publicText(category.name),
				description: publicText(category.description),
			})),
			items: itemRows.map((item) => ({
				id: item.id,
				name: publicText(item.name),
				description: publicText(item.description),
				salePrice: item.salePrice,
				imageUrl: item.imageUrl,
				imageBlurHash: item.imageBlurHash,
				trackInventory: item.trackInventory,
				isOutOfStock:
					item.isOutOfStock ||
					!(assignmentsByItem.get(item.id)?.isAvailable ?? true),
				isAvailable: item.isAvailable,
				onlineOrderingEnabled: item.onlineOrderingEnabled,
			})),
			categoryAssignments: categoryAssignments.map((assignment) => ({
				itemId: assignment.itemId,
				categoryId: assignment.categoryId,
			})),
			variantGroups: groupRows.map((group) => ({
				id: group.id,
				itemId: group.itemId,
				name: publicText(group.name),
				displayType: group.displayType,
			})),
			variants: variantRows.map((variant) => ({
				id: variant.id,
				itemId: variant.itemId,
				groupId: variant.groupId,
				name: publicText(variant.name),
				salePrice: variant.salePrice,
				isAddonPrice: variant.isAddonPrice,
				isAvailable: variant.isAvailable,
			})),
			floors: floors.map((floor) => ({
				id: floor.id,
				name: floor.name,
			})),
			tables: tables.map((table) => ({
				id: table.id,
				floorId: table.floorId,
				name: table.name,
				seats: table.seats,
			})),
		};
	});

export const getDashboard = createServerFn({ method: 'GET' }).handler(
	async () => {
		const user = await requireUser();
		let workspace: Awaited<ReturnType<typeof requireWorkspace>>;
		try {
			workspace = await requireWorkspace(getRequest().headers);
		} catch (cause) {
			const message = cause instanceof Error ? cause.message : '';
			if (message === 'Create your restaurant first')
				return {
					user,
					restaurant: null,
					role: null,
					canManageAllBranches: false,
					branches: [] as (typeof restaurants.$inferSelect)[],
					financialBranches: [] as (typeof restaurants.$inferSelect)[],
					primaryBranch: null,
					activeBranch: null,
					categories: [],
					items: [],
				};
			if (message === NO_BRANCH_ACCESS_MESSAGE) {
				const membership = await db.query.restaurantMembers.findFirst({
					where: eq(restaurantMembers.userId, user.id),
				});
				const restaurant = membership
					? await db.query.restaurants.findFirst({
							where: and(
								eq(restaurants.id, membership.restaurantId),
								isNull(restaurants.parentRestaurantId),
							),
						})
					: null;
				if (membership && restaurant)
					return {
						user,
						restaurant,
						role: membership.role,
						canManageAllBranches: false,
						branches: [] as (typeof restaurants.$inferSelect)[],
						financialBranches: [] as (typeof restaurants.$inferSelect)[],
						primaryBranch: null,
						activeBranch: null,
						categories: [],
						items: [],
					};
			}
			throw cause;
		}

		const [categoryRows, itemRows, businessBranchRows] = await Promise.all([
			db
				.select()
				.from(categories)
				.where(eq(categories.restaurantId, workspace.business.id))
				.orderBy(asc(categories.sortOrder), asc(categories.name)),
			db
				.select()
				.from(items)
				.where(eq(items.restaurantId, workspace.business.id))
				.orderBy(asc(items.sortOrder), asc(items.name)),
			db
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
				),
		]);
		return {
			user,
			restaurant: workspace.business,
			role: workspace.role,
			canManageAllBranches: businessBranchRows.every((branch) =>
				workspace.branches.some((accessible) => accessible.id === branch.id),
			),
			branches: workspace.branches,
			financialBranches: workspace.allBranches,
			primaryBranch: workspace.primaryBranch,
			activeBranch: workspace.activeBranch,
			categories: categoryRows,
			items: itemRows,
		};
	},
);
