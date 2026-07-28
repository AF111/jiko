PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_items` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`category_id` text,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text DEFAULT '{"en":""}' NOT NULL,
	`cost_price` integer DEFAULT 0 NOT NULL,
	`sale_price` integer NOT NULL,
	`image_url` text,
	`badge` text,
	`track_inventory` integer DEFAULT false NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`online_ordering_enabled` integer DEFAULT false NOT NULL,
	`is_visible` integer DEFAULT true NOT NULL,
	`is_out_of_stock` integer DEFAULT false NOT NULL,
	`is_available` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_items`("id", "restaurant_id", "category_id", "name", "slug", "description", "cost_price", "sale_price", "image_url", "badge", "track_inventory", "stock", "online_ordering_enabled", "is_visible", "is_out_of_stock", "is_available", "sort_order")
SELECT
	"id",
	"restaurant_id",
	"category_id",
	CASE WHEN trim("name_so") <> '' THEN json_object('en', "name", 'so', "name_so") ELSE json_object('en', "name") END,
	"slug",
	CASE WHEN trim("description_so") <> '' THEN json_object('en', "description", 'so', "description_so") ELSE json_object('en', "description") END,
	"cost_price",
	"sale_price",
	"image_url",
	"badge",
	"track_inventory",
	"stock",
	"online_ordering_enabled",
	"is_visible",
	"is_out_of_stock",
	"is_available",
	"sort_order"
FROM `items`;--> statement-breakpoint
DROP TABLE `items`;--> statement-breakpoint
ALTER TABLE `__new_items` RENAME TO `items`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `items_restaurant_idx` ON `items` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `items_category_idx` ON `items` (`category_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `items_restaurant_slug_unique` ON `items` (`restaurant_id`,`slug`);--> statement-breakpoint
CREATE TABLE `__new_restaurants` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`parent_restaurant_id` text,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text DEFAULT '{"en":""}' NOT NULL,
	`logo_url` text,
	`cover_url` text,
	`address` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`website` text DEFAULT '' NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`is_primary` integer DEFAULT false NOT NULL,
	`track_inventory` integer DEFAULT false NOT NULL,
	`is_published` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_restaurants`("id", "owner_id", "parent_restaurant_id", "name", "slug", "description", "logo_url", "cover_url", "address", "phone", "email", "website", "currency", "is_primary", "track_inventory", "is_published", "created_at", "updated_at")
SELECT
	"id",
	"owner_id",
	"parent_restaurant_id",
	"name",
	"slug",
	CASE WHEN trim("description_so") <> '' THEN json_object('en', "description", 'so', "description_so") ELSE json_object('en', "description") END,
	"logo_url",
	"cover_url",
	"address",
	"phone",
	"email",
	"website",
	"currency",
	"is_primary",
	"track_inventory",
	"is_published",
	"created_at",
	"updated_at"
FROM `restaurants`;--> statement-breakpoint
DROP TABLE `restaurants`;--> statement-breakpoint
ALTER TABLE `__new_restaurants` RENAME TO `restaurants`;--> statement-breakpoint
CREATE UNIQUE INDEX `restaurants_parent_slug_unique` ON `restaurants` (`parent_restaurant_id`,`slug`);--> statement-breakpoint
CREATE INDEX `restaurants_owner_idx` ON `restaurants` (`owner_id`);--> statement-breakpoint
CREATE INDEX `restaurants_parent_idx` ON `restaurants` (`parent_restaurant_id`);--> statement-breakpoint
UPDATE `categories`
SET `name` = CASE WHEN trim(`name_so`) <> '' THEN json_object('en', `name`, 'so', `name_so`) ELSE json_object('en', `name`) END;--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `name_so`;--> statement-breakpoint
UPDATE `variant_groups` SET `name` = json_object('en', `name`);--> statement-breakpoint
UPDATE `variants` SET `name` = json_object('en', `name`);
