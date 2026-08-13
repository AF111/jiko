import { relations, sql } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import {
	check,
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import type { LocalizedText } from '#/lib/localized-text';
import {
	defaultOpeningHours,
	type OpeningHours,
	type TimeFormat,
} from '#/lib/opening-hours';
import type {
	PaymentAccountConfiguration,
	PaymentAccountSnapshot,
	PaymentGatewayConfiguration,
	PaymentInstruction,
} from '#/lib/payment-gateways';
import type { StorefrontStyle } from '#/lib/storefront-style';
import { expenseCategories } from '#/lib/business-rules';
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
		taxRate: integer('tax_rate').notNull().default(0),
		receiptHeader: text('receipt_header').notNull().default(''),
		receiptFooter: text('receipt_footer').notNull().default(''),
		loyaltyEnabled: integer('loyalty_enabled', { mode: 'boolean' })
			.notNull()
			.default(false),
		loyaltyPointsPerOrder: integer('loyalty_points_per_dollar')
			.notNull()
			.default(1),
		loyaltyRedemptionEnabled: integer('loyalty_redemption_enabled', {
			mode: 'boolean',
		})
			.notNull()
			.default(true),
		loyaltyRedemptionThreshold: integer('loyalty_bonus_threshold')
			.notNull()
			.default(100),
		loyaltyRewardCredit: integer('loyalty_bonus_credit').notNull().default(500),
		isPrimary: integer('is_primary', { mode: 'boolean' })
			.notNull()
			.default(false),
		trackInventory: integer('track_inventory', { mode: 'boolean' })
			.notNull()
			.default(false),
		posCashCountingEnabled: integer('pos_cash_counting_enabled', {
			mode: 'boolean',
		})
			.notNull()
			.default(false),
		timeZone: text('time_zone').notNull().default('Africa/Mogadishu'),
		timeFormat: text('time_format')
			.$type<TimeFormat>()
			.notNull()
			.default('24h'),
		openingHours: text('opening_hours', { mode: 'json' })
			.$type<OpeningHours>()
			.notNull()
			.default(sql.raw(`'${JSON.stringify(defaultOpeningHours)}'`)),
		useSharedOpeningHours: integer('use_shared_opening_hours', {
			mode: 'boolean',
		})
			.notNull()
			.default(true),
		isPublished: integer('is_published', { mode: 'boolean' })
			.notNull()
			.default(true),
		disabledAt: integer('disabled_at', { mode: 'timestamp_ms' }),
		storefrontStyle: text('storefront_style')
			.$type<StorefrontStyle>()
			.notNull()
			.default('showcase'),
		storefrontBrandColor: text('storefront_brand_color')
			.notNull()
			.default('#6B5B95'),
		storefrontAccentColor: text('storefront_accent_color')
			.notNull()
			.default('#FF6E61'),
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
		description: text('description', { mode: 'json' })
			.$type<LocalizedText>()
			.notNull()
			.default(sql`'{"en":""}'`),
		code: text('code').notNull().default(''),
		slug: text('slug').notNull(),
		imageUrl: text('image_url'),
		imageBlurHash: text('image_blur_hash'),
		sortOrder: integer('sort_order').notNull().default(0),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		index('categories_restaurant_idx').on(table.restaurantId),
		uniqueIndex('categories_restaurant_english_name_unique').on(
			table.restaurantId,
			sql`lower(trim(${table.name} ->> '$.en'))`,
		),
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
		imageBlurHash: text('image_blur_hash'),
		badge: text('badge'),
		adjustablePrice: integer('adjustable_price', { mode: 'boolean' })
			.notNull()
			.default(false),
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
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		index('items_restaurant_idx').on(table.restaurantId),
		index('items_category_idx').on(table.categoryId),
		uniqueIndex('items_restaurant_english_name_unique').on(
			table.restaurantId,
			sql`lower(trim(${table.name} ->> '$.en'))`,
		),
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
		isAvailable: integer('is_available', { mode: 'boolean' })
			.notNull()
			.default(true),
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
		allBranches: integer('all_branches', { mode: 'boolean' })
			.notNull()
			.default(true),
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

export const discountBranches = sqliteTable(
	'discount_branches',
	{
		id: primaryKey(),
		discountId: text('discount_id')
			.notNull()
			.references(() => discounts.id, { onDelete: 'cascade' }),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
	},
	(table) => [
		uniqueIndex('discount_branches_discount_restaurant_unique').on(
			table.discountId,
			table.restaurantId,
		),
		index('discount_branches_discount_idx').on(table.discountId),
		index('discount_branches_restaurant_idx').on(table.restaurantId),
	],
);

export const customerAccounts = sqliteTable(
	'customer_accounts',
	{
		id: primaryKey(),
		phoneE164: text('phone_e164').notNull(),
		displayName: text('display_name').notNull().default(''),
		status: text('status', { enum: ['active', 'blocked'] })
			.notNull()
			.default('active'),
		phoneVerifiedAt: integer('phone_verified_at', {
			mode: 'timestamp_ms',
		}).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		uniqueIndex('customer_accounts_phone_unique').on(table.phoneE164),
	],
);

export const customers = sqliteTable(
	'customers',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		accountId: text('account_id').references(() => customerAccounts.id, {
			onDelete: 'set null',
		}),
		createdByUserId: text('created_by_user_id').references(() => users.id, {
			onDelete: 'set null',
		}),
		name: text('name').notNull(),
		email: text('email').notNull().default(''),
		phone: text('phone').notNull().default(''),
		phoneKey: text('phone_key'),
		emailKey: text('email_key'),
		notes: text('notes').notNull().default(''),
		orderCount: integer('order_count').notNull().default(0),
		totalSpentInCents: integer('total_spent_in_cents').notNull().default(0),
		creditBalance: integer('credit_balance').notNull().default(0),
		loyaltyPoints: integer('loyalty_points').notNull().default(0),
		lifetimeLoyaltyPoints: integer('lifetime_loyalty_points')
			.notNull()
			.default(0),
		status: text('status', { enum: ['active', 'banned'] })
			.notNull()
			.default('active'),
		bannedAt: integer('banned_at', { mode: 'timestamp_ms' }),
		bannedByUserId: text('banned_by_user_id').references(() => users.id, {
			onDelete: 'set null',
		}),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('customers_restaurant_idx').on(table.restaurantId),
		index('customers_created_by_user_idx').on(table.createdByUserId),
		check(
			'customers_credit_balance_non_negative',
			sql`${table.creditBalance} >= 0`,
		),
		check(
			'customers_loyalty_points_non_negative',
			sql`${table.loyaltyPoints} >= 0`,
		),
		uniqueIndex('customers_restaurant_phone_key_unique')
			.on(table.restaurantId, table.phoneKey)
			.where(sql`${table.phoneKey} is not null`),
		uniqueIndex('customers_restaurant_email_key_unique')
			.on(table.restaurantId, table.emailKey)
			.where(sql`${table.emailKey} is not null`),
		uniqueIndex('customers_restaurant_account_unique')
			.on(table.restaurantId, table.accountId)
			.where(sql`${table.accountId} is not null`),
	],
);

export const restaurantPaymentMethods = sqliteTable(
	'restaurant_payment_methods',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		provider: text('provider').notNull(),
		enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
		configuration: text('configuration', { mode: 'json' })
			.$type<Omit<PaymentGatewayConfiguration, 'provider' | 'enabled'>>()
			.notNull(),
		sortOrder: integer('sort_order').notNull().default(0),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		uniqueIndex('restaurant_payment_methods_restaurant_provider_unique').on(
			table.restaurantId,
			table.provider,
		),
		index('restaurant_payment_methods_restaurant_idx').on(table.restaurantId),
	],
);

export const restaurantPaymentAccounts = sqliteTable(
	'restaurant_payment_accounts',
	{
		id: primaryKey(),
		paymentMethodId: text('payment_method_id')
			.notNull()
			.references(() => restaurantPaymentMethods.id, { onDelete: 'cascade' }),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		label: text('label').notNull(),
		configuration: text('configuration', { mode: 'json' })
			.$type<Omit<PaymentAccountConfiguration, 'id' | 'label'>>()
			.notNull(),
		enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
		sortOrder: integer('sort_order').notNull().default(0),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		index('restaurant_payment_accounts_method_idx').on(table.paymentMethodId),
		index('restaurant_payment_accounts_restaurant_idx').on(table.restaurantId),
	],
);

export const restaurantHelpChannels = sqliteTable(
	'restaurant_help_channels',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		type: text('type', { enum: ['phone', 'whatsapp'] }).notNull(),
		label: text('label').notNull().default(''),
		value: text('value').notNull(),
		message: text('message').notNull().default(''),
		enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
		sortOrder: integer('sort_order').notNull().default(0),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		index('restaurant_help_channels_restaurant_sort_idx').on(
			table.restaurantId,
			table.sortOrder,
		),
		uniqueIndex('restaurant_help_channels_restaurant_type_value_unique').on(
			table.restaurantId,
			table.type,
			table.value,
		),
	],
);

export const customerOtpChallenges = sqliteTable(
	'customer_otp_challenges',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		phoneKey: text('phone_key').notNull(),
		codeHash: text('code_hash').notNull(),
		requestIpHash: text('request_ip_hash').notNull(),
		attempts: integer('attempts').notNull().default(0),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		consumedAt: integer('consumed_at', { mode: 'timestamp_ms' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('customer_otp_restaurant_phone_created_idx').on(
			table.restaurantId,
			table.phoneKey,
			table.createdAt,
		),
		index('customer_otp_ip_created_idx').on(
			table.requestIpHash,
			table.createdAt,
		),
	],
);

export const customerSessions = sqliteTable(
	'customer_sessions',
	{
		id: primaryKey(),
		accountId: text('account_id')
			.notNull()
			.references(() => customerAccounts.id, { onDelete: 'cascade' }),
		tokenHash: text('token_hash').notNull(),
		idleExpiresAt: integer('idle_expires_at', {
			mode: 'timestamp_ms',
		}).notNull(),
		absoluteExpiresAt: integer('absolute_expires_at', {
			mode: 'timestamp_ms',
		}).notNull(),
		lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
		revokedAt: integer('revoked_at', { mode: 'timestamp_ms' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		uniqueIndex('customer_sessions_token_hash_unique').on(table.tokenHash),
		index('customer_sessions_account_idx').on(table.accountId),
		index('customer_sessions_expiry_idx').on(table.idleExpiresAt),
	],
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
		allBranches: integer('all_branches', { mode: 'boolean' })
			.notNull()
			.default(true),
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

export const restaurantMemberBranches = sqliteTable(
	'restaurant_member_branches',
	{
		id: primaryKey(),
		memberId: text('member_id')
			.notNull()
			.references(() => restaurantMembers.id, { onDelete: 'cascade' }),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		uniqueIndex('restaurant_member_branches_member_restaurant_unique').on(
			table.memberId,
			table.restaurantId,
		),
		index('restaurant_member_branches_member_idx').on(table.memberId),
		index('restaurant_member_branches_restaurant_idx').on(table.restaurantId),
	],
);

export const diningFloors = sqliteTable(
	'dining_floors',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		sortOrder: integer('sort_order').notNull().default(0),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('dining_floors_restaurant_idx').on(table.restaurantId),
		uniqueIndex('dining_floors_restaurant_name_unique').on(
			table.restaurantId,
			table.name,
		),
	],
);

export const diningTables = sqliteTable(
	'dining_tables',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		floorId: text('floor_id')
			.notNull()
			.references(() => diningFloors.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		seats: integer('seats').notNull().default(2),
		isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
		sortOrder: integer('sort_order').notNull().default(0),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('dining_tables_restaurant_idx').on(table.restaurantId),
		index('dining_tables_floor_idx').on(table.floorId),
		uniqueIndex('dining_tables_floor_name_unique').on(
			table.floorId,
			table.name,
		),
	],
);

export const posRegisterSessions = sqliteTable(
	'pos_register_sessions',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		openedById: text('opened_by_id')
			.notNull()
			.references(() => users.id, { onDelete: 'restrict' }),
		closedById: text('closed_by_id').references(() => users.id, {
			onDelete: 'restrict',
		}),
		terminalId: text('terminal_id').references(() => posTerminals.id, {
			onDelete: 'set null',
		}),
		openingFloat: integer('opening_float').notNull().default(0),
		cashCountingEnabled: integer('cash_counting_enabled', {
			mode: 'boolean',
		})
			.notNull()
			.default(false),
		expectedTotal: integer('expected_total'),
		actualTotal: integer('actual_total'),
		totalVariance: integer('total_variance'),
		status: text('status', { enum: ['open', 'closed'] })
			.notNull()
			.default('open'),
		openedAt: integer('opened_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
		closedAt: integer('closed_at', { mode: 'timestamp_ms' }),
	},
	(table) => [
		index('pos_register_sessions_branch_idx').on(table.restaurantId),
		index('pos_register_sessions_opened_by_idx').on(table.openedById),
		index('pos_register_sessions_terminal_idx').on(table.terminalId),
		uniqueIndex('pos_register_sessions_unique_open_cashier')
			.on(table.restaurantId, table.openedById)
			.where(sql`${table.status} = 'open'`),
	],
);

export const posTerminals = sqliteTable(
	'pos_terminals',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		branchId: text('branch_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		createdById: text('created_by_id')
			.notNull()
			.references(() => users.id, { onDelete: 'restrict' }),
		code: text('code').notNull(),
		name: text('name').notNull(),
		enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
		activationCodeHash: text('activation_code_hash').notNull(),
		activationCodeCiphertext: text('activation_code_ciphertext'),
		activationCodeExpiresAt: integer('activation_code_expires_at', {
			mode: 'timestamp_ms',
		}).notNull(),
		activationCodeUsedAt: integer('activation_code_used_at', {
			mode: 'timestamp_ms',
		}),
		deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		uniqueIndex('pos_terminals_activation_code_hash_unique').on(
			table.activationCodeHash,
		),
		uniqueIndex('pos_terminals_restaurant_code_unique').on(
			table.restaurantId,
			sql`lower(trim(${table.code}))`,
		),
		index('pos_terminals_branch_idx').on(table.branchId),
	],
);

export const posDeviceRegistrations = sqliteTable(
	'pos_device_registrations',
	{
		id: primaryKey(),
		terminalId: text('terminal_id')
			.notNull()
			.references(() => posTerminals.id, { onDelete: 'cascade' }),
		tokenHash: text('token_hash').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
		lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		revokedAt: integer('revoked_at', { mode: 'timestamp_ms' }),
		deviceType: text('device_type', {
			enum: ['desktop', 'tablet', 'mobile', 'unknown'],
		})
			.notNull()
			.default('unknown'),
		platform: text('platform').notNull().default('Unknown'),
		platformVersion: text('platform_version').notNull().default(''),
		browser: text('browser').notNull().default('Unknown'),
		browserVersion: text('browser_version').notNull().default(''),
		model: text('model').notNull().default(''),
		userAgent: text('user_agent').notNull().default(''),
		clientIpHash: text('client_ip_hash').notNull().default(''),
		clientMetadata: text('client_metadata', { mode: 'json' })
			.$type<{
				timezone?: string;
				language?: string;
				screenWidth?: number;
				screenHeight?: number;
				pixelRatio?: number;
				touchPoints?: number;
			}>()
			.notNull()
			.default(sql`'{}'`),
	},
	(table) => [
		uniqueIndex('pos_device_registrations_token_hash_unique').on(
			table.tokenHash,
		),
		uniqueIndex('pos_device_registrations_terminal_active_unique')
			.on(table.terminalId)
			.where(sql`${table.revokedAt} is null`),
		index('pos_device_registrations_expiry_idx').on(table.expiresAt),
	],
);

/** Failed device activation attempts are keyed by a secret hash of IP + org code. */
export const posTerminalActivationAttempts = sqliteTable(
	'pos_terminal_activation_attempts',
	{
		attemptKey: text('attempt_key').primaryKey(),
		failureCount: integer('failure_count').notNull().default(0),
		windowStartedAt: integer('window_started_at', {
			mode: 'timestamp_ms',
		}).notNull(),
		lastFailedAt: integer('last_failed_at', {
			mode: 'timestamp_ms',
		}).notNull(),
		blockedUntil: integer('blocked_until', { mode: 'timestamp_ms' }),
	},
	(table) => [
		index('pos_terminal_activation_attempts_blocked_idx').on(
			table.blockedUntil,
		),
	],
);

/** A cashier identity is intentionally independent from both user and terminal cookies. */
export const posCashierSessions = sqliteTable(
	'pos_cashier_sessions',
	{
		id: primaryKey(),
		terminalId: text('terminal_id')
			.notNull()
			.references(() => posTerminals.id, { onDelete: 'cascade' }),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		cashierId: text('cashier_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		registerSessionId: text('register_session_id').references(
			() => posRegisterSessions.id,
			{ onDelete: 'set null' },
		),
		tokenHash: text('token_hash').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
		lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		revokedAt: integer('revoked_at', { mode: 'timestamp_ms' }),
	},
	(table) => [
		uniqueIndex('pos_cashier_sessions_token_hash_unique').on(table.tokenHash),
		uniqueIndex('pos_cashier_sessions_terminal_active_unique')
			.on(table.terminalId)
			.where(sql`${table.revokedAt} is null`),
		index('pos_cashier_sessions_terminal_idx').on(table.terminalId),
		index('pos_cashier_sessions_cashier_idx').on(table.cashierId),
		index('pos_cashier_sessions_expiry_idx').on(table.expiresAt),
	],
);

/** Failed terminal PIN attempts are retained only long enough to throttle brute force. */
export const posCashierLoginAttempts = sqliteTable(
	'pos_cashier_login_attempts',
	{
		terminalId: text('terminal_id')
			.primaryKey()
			.references(() => posTerminals.id, { onDelete: 'cascade' }),
		failureCount: integer('failure_count').notNull().default(0),
		windowStartedAt: integer('window_started_at', {
			mode: 'timestamp_ms',
		}).notNull(),
		lastFailedAt: integer('last_failed_at', {
			mode: 'timestamp_ms',
		}).notNull(),
		blockedUntil: integer('blocked_until', { mode: 'timestamp_ms' }),
	},
	(table) => [
		index('pos_cashier_login_attempts_blocked_idx').on(table.blockedUntil),
	],
);

export const posRegisterReconciliations = sqliteTable(
	'pos_register_reconciliations',
	{
		id: primaryKey(),
		sessionId: text('session_id')
			.notNull()
			.references(() => posRegisterSessions.id, { onDelete: 'cascade' }),
		paymentConfigurationId: text('payment_configuration_id').references(
			() => restaurantPaymentMethods.id,
			{ onDelete: 'set null' },
		),
		paymentAccountId: text('payment_account_id').references(
			() => restaurantPaymentAccounts.id,
			{ onDelete: 'set null' },
		),
		provider: text('provider').notNull(),
		reconciliationKey: text('reconciliation_key').notNull(),
		label: text('label').notNull(),
		accountSnapshot: text('account_snapshot', {
			mode: 'json',
		}).$type<PaymentAccountSnapshot | null>(),
		openingAmount: integer('opening_amount').notNull().default(0),
		incoming: integer('incoming').notNull().default(0),
		outgoing: integer('outgoing').notNull().default(0),
		expected: integer('expected').notNull().default(0),
		actual: integer('actual'),
		variance: integer('variance'),
	},
	(table) => [
		uniqueIndex('pos_register_reconciliations_session_key_unique').on(
			table.sessionId,
			table.reconciliationKey,
		),
		index('pos_register_reconciliations_session_idx').on(table.sessionId),
		index('pos_register_reconciliations_account_idx').on(
			table.paymentAccountId,
		),
	],
);

export const dailyOrderSequences = sqliteTable(
	'daily_order_sequences',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		orderDate: text('order_date').notNull(),
		lastNumber: integer('last_number').notNull().default(0),
	},
	(table) => [
		uniqueIndex('daily_order_sequences_branch_date_unique').on(
			table.restaurantId,
			table.orderDate,
		),
	],
);

export const orders = sqliteTable(
	'orders',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		cashierId: text('cashier_id').references(() => users.id, {
			onDelete: 'set null',
		}),
		registerSessionId: text('register_session_id').references(
			() => posRegisterSessions.id,
			{ onDelete: 'set null' },
		),
		terminalId: text('terminal_id').references(() => posTerminals.id, {
			onDelete: 'set null',
		}),
		customerId: text('customer_id').references(() => customers.id, {
			onDelete: 'set null',
		}),
		floorId: text('floor_id').references(() => diningFloors.id, {
			onDelete: 'set null',
		}),
		tableId: text('table_id').references(() => diningTables.id, {
			onDelete: 'set null',
		}),
		orderDate: text('order_date').notNull(),
		orderNumber: integer('order_number').notNull(),
		orderRef: text('order_ref'),
		alias: text('alias'),
		source: text('source', { enum: ['pos', 'online'] })
			.notNull()
			.default('pos'),
		customerPhone: text('customer_phone').notNull().default(''),
		deliveryAddress: text('delivery_address').notNull().default(''),
		type: text('type', { enum: ['dine_in', 'takeaway', 'delivery'] })
			.notNull()
			.default('dine_in'),
		workflow: text('workflow', { enum: ['pay_first', 'pay_later'] })
			.notNull()
			.default('pay_later'),
		status: text('status', {
			enum: ['held', 'open', 'settling', 'completed', 'served', 'cancelled'],
		})
			.notNull()
			.default('held'),
		kitchenStatus: text('kitchen_status', {
			enum: ['to_cook', 'cooking', 'done'],
		}),
		paymentStatus: text('payment_status', {
			enum: [
				'unpaid',
				'awaiting_payment',
				'paid',
				'partially_refunded',
				'refunded',
			],
		})
			.notNull()
			.default('unpaid'),
		paymentMethod: text('payment_method'),
		requestedPaymentProvider: text('requested_payment_provider'),
		notes: text('notes').notNull().default(''),
		kitchenNotes: text('kitchen_notes').notNull().default(''),
		subtotal: integer('subtotal').notNull().default(0),
		discountId: text('discount_id').references(() => discounts.id, {
			onDelete: 'set null',
		}),
		discountCode: text('discount_code'),
		discountAmount: integer('discount_amount').notNull().default(0),
		taxAmount: integer('tax_amount').notNull().default(0),
		total: integer('total').notNull().default(0),
		refundedAmount: integer('refunded_amount').notNull().default(0),
		inventoryCommitted: integer('inventory_committed', { mode: 'boolean' })
			.notNull()
			.default(false),
		scheduledFor: integer('scheduled_for', { mode: 'timestamp_ms' }),
		sentAt: integer('sent_at', { mode: 'timestamp_ms' }),
		paidAt: integer('paid_at', { mode: 'timestamp_ms' }),
		completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		uniqueIndex('orders_branch_date_number_unique').on(
			table.restaurantId,
			table.orderDate,
			table.orderNumber,
		),
		uniqueIndex('orders_branch_ref_unique').on(
			table.restaurantId,
			table.orderRef,
		),
		index('orders_branch_status_idx').on(table.restaurantId, table.status),
		index('orders_cashier_idx').on(table.cashierId),
		index('orders_terminal_idx').on(table.terminalId),
		index('orders_customer_idx').on(table.customerId),
	],
);

export const orderLines = sqliteTable(
	'order_lines',
	{
		id: primaryKey(),
		orderId: text('order_id')
			.notNull()
			.references(() => orders.id, { onDelete: 'cascade' }),
		itemId: text('item_id').references(() => items.id, {
			onDelete: 'set null',
		}),
		itemName: text('item_name', { mode: 'json' })
			.$type<LocalizedText>()
			.notNull(),
		quantity: integer('quantity').notNull(),
		basePrice: integer('base_price').notNull(),
		unitCost: integer('unit_cost').notNull().default(0),
		unitPrice: integer('unit_price').notNull(),
		priceOverride: integer('price_override'),
		inventoryTracked: integer('inventory_tracked', { mode: 'boolean' })
			.notNull()
			.default(false),
		notes: text('notes').notNull().default(''),
		lineTotal: integer('line_total').notNull(),
	},
	(table) => [
		index('order_lines_order_idx').on(table.orderId),
		index('order_lines_item_idx').on(table.itemId),
	],
);

export const orderLineModifiers = sqliteTable(
	'order_line_modifiers',
	{
		id: primaryKey(),
		orderLineId: text('order_line_id')
			.notNull()
			.references(() => orderLines.id, { onDelete: 'cascade' }),
		variantId: text('variant_id').references(() => variants.id, {
			onDelete: 'set null',
		}),
		groupName: text('group_name', { mode: 'json' })
			.$type<LocalizedText>()
			.notNull(),
		variantName: text('variant_name', { mode: 'json' })
			.$type<LocalizedText>()
			.notNull(),
		price: integer('price').notNull().default(0),
	},
	(table) => [index('order_line_modifiers_line_idx').on(table.orderLineId)],
);

export const orderRefunds = sqliteTable(
	'order_refunds',
	{
		id: primaryKey(),
		orderId: text('order_id')
			.notNull()
			.references(() => orders.id, { onDelete: 'cascade' }),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'restrict' }),
		cashierId: text('cashier_id')
			.notNull()
			.references(() => users.id, { onDelete: 'restrict' }),
		registerSessionId: text('register_session_id').references(
			() => posRegisterSessions.id,
			{ onDelete: 'set null' },
		),
		amount: integer('amount').notNull(),
		destination: text('destination', {
			enum: ['original', 'customer_credit'],
		}).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('order_refunds_order_idx').on(table.orderId),
		index('order_refunds_branch_idx').on(table.restaurantId),
	],
);

export const orderLineRefunds = sqliteTable(
	'order_line_refunds',
	{
		id: primaryKey(),
		orderId: text('order_id')
			.notNull()
			.references(() => orders.id, { onDelete: 'cascade' }),
		orderLineId: text('order_line_id')
			.notNull()
			.references(() => orderLines.id, { onDelete: 'cascade' }),
		refundId: text('refund_id').references(() => orderRefunds.id, {
			onDelete: 'cascade',
		}),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'restrict' }),
		cashierId: text('cashier_id')
			.notNull()
			.references(() => users.id, { onDelete: 'restrict' }),
		quantity: integer('quantity').notNull(),
		amount: integer('amount').notNull(),
		destination: text('destination', {
			enum: ['original', 'customer_credit'],
		}).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('order_line_refunds_order_idx').on(table.orderId),
		index('order_line_refunds_line_idx').on(table.orderLineId),
	],
);

export const displayTokens = sqliteTable(
	'display_tokens',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		createdById: text('created_by_id')
			.notNull()
			.references(() => users.id, { onDelete: 'restrict' }),
		type: text('type', { enum: ['customer_orders', 'kitchen'] })
			.notNull()
			.default('customer_orders'),
		name: text('name').notNull().default('Customer order display'),
		tokenHash: text('token_hash').notNull(),
		tokenPrefix: text('token_prefix').notNull(),
		tokenCiphertext: text('token_ciphertext'),
		passwordHash: text('password_hash'),
		passwordCiphertext: text('password_ciphertext'),
		passwordUpdatedAt: integer('password_updated_at', {
			mode: 'timestamp_ms',
		}),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		uniqueIndex('display_tokens_hash_unique').on(table.tokenHash),
		index('display_tokens_branch_idx').on(table.restaurantId),
	],
);

export const displaySessions = sqliteTable(
	'display_sessions',
	{
		id: primaryKey(),
		displayTokenId: text('display_token_id')
			.notNull()
			.references(() => displayTokens.id, { onDelete: 'cascade' }),
		tokenHash: text('token_hash').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
		lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
		idleExpiresAt: integer('idle_expires_at', {
			mode: 'timestamp_ms',
		}).notNull(),
	},
	(table) => [
		uniqueIndex('display_sessions_hash_unique').on(table.tokenHash),
		index('display_sessions_display_token_idx').on(table.displayTokenId),
		index('display_sessions_expiry_idx').on(table.idleExpiresAt),
	],
);

export const displayLoginAttempts = sqliteTable(
	'display_login_attempts',
	{
		id: primaryKey(),
		displayTokenId: text('display_token_id')
			.notNull()
			.references(() => displayTokens.id, { onDelete: 'cascade' }),
		ipHash: text('ip_hash').notNull(),
		attemptedAt: integer('attempted_at', { mode: 'timestamp_ms' }).notNull(),
	},
	(table) => [
		index('display_login_attempts_token_ip_time_idx').on(
			table.displayTokenId,
			table.ipHash,
			table.attemptedAt,
		),
	],
);

export const orderPayments = sqliteTable(
	'order_payments',
	{
		id: primaryKey(),
		orderId: text('order_id').references(() => orders.id, {
			onDelete: 'restrict',
		}),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'restrict' }),
		cashierId: text('cashier_id').references(() => users.id, {
			onDelete: 'set null',
		}),
		registerSessionId: text('register_session_id').references(
			() => posRegisterSessions.id,
			{ onDelete: 'set null' },
		),
		paymentConfigurationId: text('payment_configuration_id').references(
			() => restaurantPaymentMethods.id,
			{ onDelete: 'set null' },
		),
		paymentAccountId: text('payment_account_id').references(
			() => restaurantPaymentAccounts.id,
			{ onDelete: 'set null' },
		),
		paymentAccountSnapshot: text('payment_account_snapshot', {
			mode: 'json',
		}).$type<PaymentAccountSnapshot | null>(),
		method: text('method').notNull(),
		kind: text('kind', { enum: ['payment', 'refund'] })
			.notNull()
			.default('payment'),
		amount: integer('amount').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('order_payments_order_idx').on(table.orderId),
		index('order_payments_branch_idx').on(table.restaurantId),
	],
);

export const paymentIntents = sqliteTable(
	'payment_intents',
	{
		id: primaryKey(),
		orderId: text('order_id')
			.notNull()
			.references(() => orders.id, { onDelete: 'cascade' }),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		paymentConfigurationId: text('payment_configuration_id').references(
			() => restaurantPaymentMethods.id,
			{ onDelete: 'set null' },
		),
		paymentAccountId: text('payment_account_id').references(
			() => restaurantPaymentAccounts.id,
			{ onDelete: 'set null' },
		),
		paymentAccountSnapshot: text('payment_account_snapshot', {
			mode: 'json',
		}).$type<PaymentAccountSnapshot | null>(),
		provider: text('provider').notNull(),
		amount: integer('amount').notNull(),
		status: text('status', {
			enum: ['pending', 'confirmed', 'expired', 'cancelled'],
		})
			.notNull()
			.default('pending'),
		reference: text('reference').notNull(),
		instruction: text('instruction', { mode: 'json' })
			.$type<PaymentInstruction>()
			.notNull(),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
		confirmedAt: integer('confirmed_at', { mode: 'timestamp_ms' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		index('payment_intents_order_idx').on(table.orderId),
		index('payment_intents_branch_status_idx').on(
			table.restaurantId,
			table.status,
		),
	],
);

export const customerOrderRequests = sqliteTable(
	'customer_order_requests',
	{
		id: primaryKey(),
		accountId: text('account_id').references(() => customerAccounts.id, {
			onDelete: 'cascade',
		}),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		idempotencyKey: text('idempotency_key').notNull(),
		requestHash: text('request_hash').notNull(),
		orderId: text('order_id').references(() => orders.id, {
			onDelete: 'set null',
		}),
		status: text('status', {
			enum: ['processing', 'completed', 'failed'],
		})
			.notNull()
			.default('processing'),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		uniqueIndex('customer_order_requests_account_restaurant_key_unique').on(
			table.accountId,
			table.restaurantId,
			table.idempotencyKey,
		),
		uniqueIndex('customer_order_requests_guest_restaurant_key_unique')
			.on(table.restaurantId, table.idempotencyKey)
			.where(sql`${table.accountId} is null`),
		index('customer_order_requests_order_idx').on(table.orderId),
	],
);

export const customerBalanceTransactions = sqliteTable(
	'customer_balance_transactions',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		customerId: text('customer_id')
			.notNull()
			.references(() => customers.id, { onDelete: 'cascade' }),
		orderId: text('order_id').references(() => orders.id, {
			onDelete: 'set null',
		}),
		createdById: text('created_by_id').references(() => users.id, {
			onDelete: 'set null',
		}),
		actorType: text('actor_type', {
			enum: ['staff', 'customer', 'system'],
		})
			.notNull()
			.default('staff'),
		kind: text('kind', {
			enum: [
				'credit_award',
				'credit_spend',
				'refund_to_credit',
				'loyalty_earned',
				'loyalty_bonus',
				'manual_adjustment',
			],
		}).notNull(),
		creditAmount: integer('credit_amount').notNull().default(0),
		pointsAmount: integer('points_amount').notNull().default(0),
		note: text('note').notNull().default(''),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('customer_balance_transactions_customer_idx').on(table.customerId),
		index('customer_balance_transactions_order_idx').on(table.orderId),
	],
);

export const ledgerTransactions = sqliteTable(
	'ledger_transactions',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'restrict' }),
		orderId: text('order_id').references(() => orders.id, {
			onDelete: 'restrict',
		}),
		description: text('description').notNull(),
		createdById: text('created_by_id').references(() => users.id, {
			onDelete: 'set null',
		}),
		actorType: text('actor_type', {
			enum: ['staff', 'customer', 'system'],
		})
			.notNull()
			.default('staff'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('ledger_transactions_branch_idx').on(table.restaurantId),
		uniqueIndex('ledger_transactions_order_unique')
			.on(table.orderId)
			.where(sql`${table.orderId} is not null`),
	],
);

export const ledgerEntries = sqliteTable(
	'ledger_entries',
	{
		id: primaryKey(),
		transactionId: text('transaction_id')
			.notNull()
			.references(() => ledgerTransactions.id, { onDelete: 'restrict' }),
		accountCode: text('account_code').notNull(),
		debit: integer('debit').notNull().default(0),
		credit: integer('credit').notNull().default(0),
	},
	(table) => [index('ledger_entries_transaction_idx').on(table.transactionId)],
);

export const expensePaymentMethods = [
	'cash',
	'evc_plus',
	'edahab',
	'bank_transfer',
	'other',
] as const;

export const expenses = sqliteTable(
	'expenses',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'restrict' }),
		createdById: text('created_by_id')
			.notNull()
			.references(() => users.id, { onDelete: 'restrict' }),
		category: text('category', { enum: expenseCategories }).notNull(),
		description: text('description').notNull(),
		amount: integer('amount').notNull(),
		expenseDate: text('expense_date').notNull(),
		payee: text('payee').notNull().default(''),
		paymentMethod: text('payment_method', {
			enum: expensePaymentMethods,
		})
			.notNull()
			.default('cash'),
		reference: text('reference').notNull().default(''),
		notes: text('notes').notNull().default(''),
		receiptUrl: text('receipt_url'),
		voidedAt: integer('voided_at', { mode: 'timestamp_ms' }),
		voidedById: text('voided_by_id').references(() => users.id, {
			onDelete: 'restrict',
		}),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date()),
	},
	(table) => [
		index('expenses_branch_date_idx').on(table.restaurantId, table.expenseDate),
		index('expenses_category_idx').on(table.category),
		index('expenses_created_by_idx').on(table.createdById),
		index('expenses_voided_idx').on(table.voidedAt),
	],
);

export const notifications = sqliteTable(
	'notifications',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		branchId: text('branch_id').references(() => restaurants.id, {
			onDelete: 'set null',
		}),
		type: text('type').notNull(),
		title: text('title').notNull(),
		message: text('message').notNull(),
		entityType: text('entity_type'),
		entityId: text('entity_id'),
		data: text('data').notNull().default('{}'),
		dedupeKey: text('dedupe_key'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('notifications_restaurant_created_idx').on(
			table.restaurantId,
			table.createdAt,
		),
		index('notifications_branch_created_idx').on(
			table.branchId,
			table.createdAt,
		),
		uniqueIndex('notifications_restaurant_dedupe_unique')
			.on(table.restaurantId, table.dedupeKey)
			.where(sql`${table.dedupeKey} is not null`),
	],
);

export const notificationReads = sqliteTable(
	'notification_reads',
	{
		id: primaryKey(),
		notificationId: text('notification_id')
			.notNull()
			.references(() => notifications.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		readAt: integer('read_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		uniqueIndex('notification_reads_notification_user_unique').on(
			table.notificationId,
			table.userId,
		),
		index('notification_reads_user_read_idx').on(table.userId, table.readAt),
	],
);

export const auditLogs = sqliteTable(
	'audit_logs',
	{
		id: primaryKey(),
		restaurantId: text('restaurant_id')
			.notNull()
			.references(() => restaurants.id, { onDelete: 'cascade' }),
		branchId: text('branch_id').references(() => restaurants.id, {
			onDelete: 'set null',
		}),
		actorUserId: text('actor_user_id').references(() => users.id, {
			onDelete: 'set null',
		}),
		actorType: text('actor_type', {
			enum: ['staff', 'customer', 'api', 'system'],
		}).notNull(),
		action: text('action').notNull(),
		entityType: text('entity_type').notNull(),
		entityId: text('entity_id'),
		metadata: text('metadata').notNull().default('{}'),
		ipHash: text('ip_hash'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [
		index('audit_logs_restaurant_created_idx').on(
			table.restaurantId,
			table.createdAt,
		),
		index('audit_logs_branch_created_idx').on(table.branchId, table.createdAt),
		index('audit_logs_actor_created_idx').on(
			table.actorUserId,
			table.createdAt,
		),
		index('audit_logs_entity_created_idx').on(
			table.entityType,
			table.entityId,
			table.createdAt,
		),
	],
);

export const waitlistEntries = sqliteTable(
	'waitlist_entries',
	{
		id: primaryKey(),
		email: text('email').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
	},
	(table) => [uniqueIndex('waitlist_entries_email_unique').on(table.email)],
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
	discountAssignments: many(discountBranches),
	customers: many(customers),
	paymentMethods: many(restaurantPaymentMethods),
	paymentAccounts: many(restaurantPaymentAccounts),
	customerOtpChallenges: many(customerOtpChallenges),
	expenses: many(expenses),
}));

export const restaurantPaymentMethodsRelations = relations(
	restaurantPaymentMethods,
	({ one, many }) => ({
		restaurant: one(restaurants, {
			fields: [restaurantPaymentMethods.restaurantId],
			references: [restaurants.id],
		}),
		accounts: many(restaurantPaymentAccounts),
	}),
);

export const restaurantPaymentAccountsRelations = relations(
	restaurantPaymentAccounts,
	({ one }) => ({
		restaurant: one(restaurants, {
			fields: [restaurantPaymentAccounts.restaurantId],
			references: [restaurants.id],
		}),
		paymentMethod: one(restaurantPaymentMethods, {
			fields: [restaurantPaymentAccounts.paymentMethodId],
			references: [restaurantPaymentMethods.id],
		}),
	}),
);

export const customerOtpChallengesRelations = relations(
	customerOtpChallenges,
	({ one }) => ({
		restaurant: one(restaurants, {
			fields: [customerOtpChallenges.restaurantId],
			references: [restaurants.id],
		}),
	}),
);

export const customerSessionsRelations = relations(
	customerSessions,
	({ one }) => ({
		account: one(customerAccounts, {
			fields: [customerSessions.accountId],
			references: [customerAccounts.id],
		}),
	}),
);

export const customerAccountsRelations = relations(
	customerAccounts,
	({ many }) => ({
		customers: many(customers),
		sessions: many(customerSessions),
	}),
);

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

export const discountsRelations = relations(discounts, ({ one, many }) => ({
	restaurant: one(restaurants, {
		fields: [discounts.restaurantId],
		references: [restaurants.id],
	}),
	branchAssignments: many(discountBranches),
}));

export const discountBranchesRelations = relations(
	discountBranches,
	({ one }) => ({
		discount: one(discounts, {
			fields: [discountBranches.discountId],
			references: [discounts.id],
		}),
		restaurant: one(restaurants, {
			fields: [discountBranches.restaurantId],
			references: [restaurants.id],
		}),
	}),
);

export const expensesRelations = relations(expenses, ({ one }) => ({
	restaurant: one(restaurants, {
		fields: [expenses.restaurantId],
		references: [restaurants.id],
	}),
	createdBy: one(users, {
		fields: [expenses.createdById],
		references: [users.id],
	}),
	voidedBy: one(users, {
		fields: [expenses.voidedById],
		references: [users.id],
	}),
}));
