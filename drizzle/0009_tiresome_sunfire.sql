ALTER TABLE `items` RENAME COLUMN "price" TO "sale_price";--> statement-breakpoint
CREATE TABLE `item_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`category_id` text NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `item_categories_item_category_unique` ON `item_categories` (`item_id`,`category_id`);--> statement-breakpoint
CREATE INDEX `item_categories_category_idx` ON `item_categories` (`category_id`);--> statement-breakpoint
INSERT INTO `item_categories` (`id`, `item_id`, `category_id`)
SELECT lower(hex(randomblob(16))), `id`, `category_id`
FROM `items`
WHERE `category_id` IS NOT NULL;--> statement-breakpoint
CREATE TABLE `variant_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`item_id` text NOT NULL,
	`name` text NOT NULL,
	`display_type` text DEFAULT 'pills' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `variant_groups_restaurant_idx` ON `variant_groups` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `variant_groups_item_idx` ON `variant_groups` (`item_id`);--> statement-breakpoint
DELETE FROM `variants` WHERE lower(`name`) = 'default';--> statement-breakpoint
INSERT INTO `variant_groups` (`id`, `restaurant_id`, `item_id`, `name`, `display_type`, `sort_order`)
SELECT `item_id` || '-options', min(`restaurant_id`), `item_id`, 'Options', 'pills', 0
FROM `variants`
GROUP BY `item_id`;--> statement-breakpoint
ALTER TABLE `items` ADD `cost_price` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_variants` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`item_id` text NOT NULL,
	`group_id` text NOT NULL,
	`name` text NOT NULL,
	`sku` text DEFAULT '' NOT NULL,
	`cost_price` integer,
	`sale_price` integer,
	`is_addon_price` integer DEFAULT false NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`is_available` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`group_id`) REFERENCES `variant_groups`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_variants`("id", "restaurant_id", "item_id", "group_id", "name", "sku", "cost_price", "sale_price", "is_addon_price", "stock", "is_available")
SELECT "id", "restaurant_id", "item_id", "item_id" || '-options', "name", "sku", "cost_price", "sale_price", false, "stock", "is_available"
FROM `variants`;--> statement-breakpoint
DROP TABLE `variants`;--> statement-breakpoint
ALTER TABLE `__new_variants` RENAME TO `variants`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `variants_restaurant_idx` ON `variants` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `variants_item_idx` ON `variants` (`item_id`);--> statement-breakpoint
CREATE INDEX `variants_group_idx` ON `variants` (`group_id`);
