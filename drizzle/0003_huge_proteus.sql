ALTER TABLE `menu_categories` RENAME TO `categories`;--> statement-breakpoint
ALTER TABLE `menu_items` RENAME TO `items`;--> statement-breakpoint
ALTER TABLE `product_variants` RENAME TO `variants`;--> statement-breakpoint
ALTER TABLE `items` RENAME COLUMN "price_in_cents" TO "price";--> statement-breakpoint
ALTER TABLE `variants` RENAME COLUMN "price_in_cents" TO "sale_price";--> statement-breakpoint
DROP TABLE `composite_components`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`name` text NOT NULL,
	`image_url` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_categories`("id", "restaurant_id", "name", "image_url", "sort_order") SELECT "id", "restaurant_id", "name", "image_url", "sort_order" FROM `categories`;--> statement-breakpoint
DROP TABLE `categories`;--> statement-breakpoint
ALTER TABLE `__new_categories` RENAME TO `categories`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `menu_categories_restaurant_idx` ON `categories` (`restaurant_id`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_items` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`category_id` text,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`price` integer NOT NULL,
	`image_url` text,
	`badge` text,
	`sku` text DEFAULT '' NOT NULL,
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
INSERT INTO `__new_items`("id", "restaurant_id", "category_id", "name", "description", "price", "image_url", "badge", "sku", "track_inventory", "stock", "online_ordering_enabled", "is_visible", "is_out_of_stock", "is_available", "sort_order") SELECT "id", "restaurant_id", "category_id", "name", "description", "price", "image_url", "badge", "sku", "track_inventory", "stock", "online_ordering_enabled", "is_visible", "is_out_of_stock", "is_available", "sort_order" FROM `items`;--> statement-breakpoint
DROP TABLE `items`;--> statement-breakpoint
ALTER TABLE `__new_items` RENAME TO `items`;--> statement-breakpoint
CREATE INDEX `menu_items_restaurant_idx` ON `items` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `menu_items_category_idx` ON `items` (`category_id`);--> statement-breakpoint
CREATE TABLE `__new_variants` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`product_id` text NOT NULL,
	`name` text NOT NULL,
	`sku` text DEFAULT '' NOT NULL,
	`cost_price` integer DEFAULT 0 NOT NULL,
	`sale_price` integer NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`is_available` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_variants`("id", "restaurant_id", "product_id", "name", "sku", "cost_price", "sale_price", "stock", "is_available") SELECT "id", "restaurant_id", "product_id", "name", "sku", 0, "sale_price", "stock", "is_available" FROM `variants`;--> statement-breakpoint
DROP TABLE `variants`;--> statement-breakpoint
ALTER TABLE `__new_variants` RENAME TO `variants`;--> statement-breakpoint
CREATE INDEX `variants_restaurant_idx` ON `variants` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `variants_product_idx` ON `variants` (`product_id`);--> statement-breakpoint
CREATE TABLE `__new_product_branches` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`track_inventory` integer DEFAULT false NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_product_branches`("id", "product_id", "restaurant_id", "track_inventory", "stock") SELECT "id", "product_id", "restaurant_id", "track_inventory", "stock" FROM `product_branches`;--> statement-breakpoint
DROP TABLE `product_branches`;--> statement-breakpoint
ALTER TABLE `__new_product_branches` RENAME TO `product_branches`;--> statement-breakpoint
CREATE UNIQUE INDEX `product_branches_product_restaurant_unique` ON `product_branches` (`product_id`,`restaurant_id`);--> statement-breakpoint
CREATE INDEX `product_branches_restaurant_idx` ON `product_branches` (`restaurant_id`);
--> statement-breakpoint
PRAGMA foreign_keys=ON;
