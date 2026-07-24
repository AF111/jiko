import { relations, sql } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import {
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import type { LocalizedText } from '#/lib/localized-text';
import { users } from './auth-schema';
import { primaryKey } from './utils';

export const restaurants = sqliteTable(
	'restaurants',
	{
		id: primaryKey(),
		ownerId: text('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		parentRestaurantId: text('parent_restaurant_id').references(
			(): AnySQLiteColumn => restaurants.id,
			{
				onDelete: 'cascade',
			},
		),
		name: text('name').notNull(),
		slug: text('slug').notNull(),
		description: text('description', { mode: 'json' })
			.$type<LocalizedText>()
			.notNull()
			.default(sql`'{"en":""}'`),
		logoUrl: text('logo_url'),
		coverUrl: text('cover_url'),
		address: text('address').notNull().default(''),
		phone: text('phone').notNull().default(''),
		email: text('email').notNull().default(''),
		website: text('website').notNull().default(''),
		currency: text('currency').notNull().default('USD'),
		isPrimary: integer('is_primary', { mode: 'boolean' })
			.notNull()
			.default(false),
		trackInventory: integer('track_inventory', { mode: 'boolean' })
			.notNull()
			.default(false),
		isPublished: integer('is_published', { mode: 'boolean' })
			.notNull()
			.default(true),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		uniqueIndex('restaurants_parent_slug_unique').on(
			table.parentRestaurantId,
			table.slug,
		),
		index('restaurants_owner_idx').on(table.ownerId),
		index('restaurants_parent_idx').on(table.parentRestaurantId),
	],
);

export const categories = sqliteTable(
	'categories',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		name: text('name', { mode: 'json' }).$type<LocalizedText>().notNull(),
		code: text('code').notNull().default(''),
		slug: text('slug').notNull(),
		imageUrl: text('image_url'),
		sortOrder: integer('sort_order').notNull().default(0),
	},
	(table) => [
		index('categories_restaurant_idx').on(table.restaurantId),
		uniqueIndex('categories_restaurant_slug_unique').on(
			table.restaurantId,
			table.slug,
		),
		uniqueIndex('categories_restaurant_code_unique').on(
			table.restaurantId,
			table.code,
		),
	],
);

export const items = sqliteTable(
	'items',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		categoryId: text('category_id').references(() => categories.id, {
			onDelete: 'set null',
		}),
		name: text('name', { mode: 'json' }).$type<LocalizedText>().notNull(),
		slug: text('slug').notNull(),
		description: text('description', { mode: 'json' })
			.$type<LocalizedText>()
			.notNull()
			.default(sql`'{"en":""}'`),
		costPrice: integer('cost_price').notNull().default(0),
		salePrice: integer('sale_price').notNull(),
		imageUrl: text('image_url'),
		badge: text('badge'),
		trackInventory: integer('track_inventory', { mode: 'boolean' })
			.notNull()
			.default(false),
		stock: integer('stock').notNull().default(0),
		onlineOrderingEnabled: integer('online_ordering_enabled', {
			mode: 'boolean',
		})
			.notNull()
			.default(false),
		isVisible: integer('is_visible', { mode: 'boolean' })
			.notNull()
			.default(true),
		isOutOfStock: integer('is_out_of_stock', { mode: 'boolean' })
			.notNull()
			.default(false),
		isAvailable: integer('is_available', { mode: 'boolean' })
			.notNull()
			.default(true),
		sortOrder: integer('sort_order').notNull().default(0),
	},
	(table) => [
		index('items_restaurant_idx').on(table.restaurantId),
		index('items_category_idx').on(table.categoryId),
		uniqueIndex('items_restaurant_slug_unique').on(
			table.restaurantId,
			table.slug,
		),
	],
);

export const itemCategories = sqliteTable(
	'item_categories',
	{
		id: primaryKey(),
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		categoryId: text('category_id')
			.notNull()
			.references(() => categories.id, { onDelete: 'cascade' }),
	},
	(table) => [
		uniqueIndex('item_categories_item_category_unique').on(
			table.itemId,
			table.categoryId,
		),
		index('item_categories_category_idx').on(table.categoryId),
	],
);

export const itemBranches = sqliteTable(
	'item_branches',
	{
		id: primaryKey(),
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		trackInventory: integer('track_inventory', { mode: 'boolean' })
			.notNull()
			.default(false),
		stock: integer('stock').notNull().default(0),
	},
	(table) => [
		uniqueIndex('item_branches_item_restaurant_unique').on(
			table.itemId,
			table.restaurantId,
		),
		index('item_branches_restaurant_idx').on(table.restaurantId),
	],
);

export const variantGroups = sqliteTable(
	'variant_groups',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		name: text('name', { mode: 'json' }).$type<LocalizedText>().notNull(),
		displayType: text('display_type', {
			enum: ['pills', 'select', 'radio', 'checkboxes'],
		})
			.notNull()
			.default('pills'),
		sortOrder: integer('sort_order').notNull().default(0),
	},
	(table) => [
		index('variant_groups_restaurant_idx').on(table.restaurantId),
		index('variant_groups_item_idx').on(table.itemId),
	],
);

export const variants = sqliteTable(
	'variants',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		groupId: text('group_id')
			.notNull()
			.references(() => variantGroups.id, { onDelete: 'cascade' }),
		name: text('name', { mode: 'json' }).$type<LocalizedText>().notNull(),
		costPrice: integer('cost_price'),
		salePrice: integer('sale_price'),
		isAddonPrice: integer('is_addon_price', { mode: 'boolean' })
			.notNull()
			.default(false),
		stock: integer('stock').notNull().default(0),
		isAvailable: integer('is_available', { mode: 'boolean' })
			.notNull()
			.default(true),
	},
	(table) => [
		index('variants_restaurant_idx').on(table.restaurantId),
		index('variants_item_idx').on(table.itemId),
		index('variants_group_idx').on(table.groupId),
	],
);

export const discounts = sqliteTable(
	'discounts',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		code: text('code').notNull(),
		type: text('type', { enum: ['percentage', 'fixed'] }).notNull(),
		value: integer('value').notNull(),
		isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
		usageCount: integer('usage_count').notNull().default(0),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('discounts_restaurant_idx').on(table.restaurantId),
		uniqueIndex('discounts_restaurant_code_unique').on(
			table.restaurantId,
			table.code,
		),
	],
);

export const customers = sqliteTable(
	'customers',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		email: text('email').notNull().default(''),
		phone: text('phone').notNull().default(''),
		notes: text('notes').notNull().default(''),
		orderCount: integer('order_count').notNull().default(0),
		totalSpentInCents: integer('total_spent_in_cents').notNull().default(0),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [index('customers_restaurant_idx').on(table.restaurantId)],
);

export const restaurantMembers = sqliteTable(
	'restaurant_members',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		role: text('role', {
			enum: ['cashier', 'sales_manager', 'admin', 'super_admin'],
		})
			.notNull()
			.default('cashier'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		uniqueIndex('restaurant_members_restaurant_user_unique').on(
			table.restaurantId,
			table.userId,
		),
		index('restaurant_members_user_idx').on(table.userId),
	],
);

export const restaurantsRelations = relations(restaurants, ({ one, many }) => ({
	owner: one(users, {
		fields: [restaurants.ownerId],
		references: [users.id],
	}),
	categories: many(categories),
	items: many(items),
	variants: many(variants),
	discounts: many(discounts),
	customers: many(customers),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
	restaurant: one(restaurants, {
		fields: [categories.restaurantId],
		references: [restaurants.id],
	}),
	items: many(items),
}));

export const itemsRelations = relations(items, ({ one, many }) => ({
	restaurant: one(restaurants, {
		fields: [items.restaurantId],
		references: [restaurants.id],
	}),
	category: one(categories, {
		fields: [items.categoryId],
		references: [categories.id],
	}),
	categoryAssignments: many(itemCategories),
	variantGroups: many(variantGroups),
}));

export const itemCategoriesRelations = relations(itemCategories, ({ one }) => ({
	item: one(items, {
		fields: [itemCategories.itemId],
		references: [items.id],
	}),
	category: one(categories, {
		fields: [itemCategories.categoryId],
		references: [categories.id],
	}),
}));

export const variantGroupsRelations = relations(
	variantGroups,
	({ one, many }) => ({
		item: one(items, {
			fields: [variantGroups.itemId],
			references: [items.id],
		}),
		variants: many(variants),
	}),
);

export const variantsRelations = relations(variants, ({ one }) => ({
	restaurant: one(restaurants, {
		fields: [variants.restaurantId],
		references: [restaurants.id],
	}),
	item: one(items, {
		fields: [variants.itemId],
		references: [items.id],
	}),
	group: one(variantGroups, {
		fields: [variants.groupId],
		references: [variantGroups.id],
	}),
}));
