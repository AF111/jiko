CREATE TABLE `businesses` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`logo_url` text,
	`default_currency` text DEFAULT 'USD' NOT NULL,
	`track_inventory_by_default` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `businesses_owner_unique` ON `businesses` (`owner_id`);--> statement-breakpoint
CREATE TABLE `product_branches` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`track_inventory` integer DEFAULT false NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `menu_items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_branches_product_restaurant_unique` ON `product_branches` (`product_id`,`restaurant_id`);--> statement-breakpoint
CREATE INDEX `product_branches_restaurant_idx` ON `product_branches` (`restaurant_id`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_menu_items` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`category_id` text,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`price_in_cents` integer NOT NULL,
	`image_url` text,
	`badge` text,
	`product_type` text DEFAULT 'standard' NOT NULL,
	`sku` text DEFAULT '' NOT NULL,
	`track_inventory` integer DEFAULT false NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`online_ordering_enabled` integer DEFAULT false NOT NULL,
	`is_visible` integer DEFAULT true NOT NULL,
	`is_out_of_stock` integer DEFAULT false NOT NULL,
	`is_available` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `menu_categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_menu_items`("id", "restaurant_id", "category_id", "name", "description", "price_in_cents", "image_url", "badge", "product_type", "sku", "track_inventory", "stock", "online_ordering_enabled", "is_visible", "is_out_of_stock", "is_available", "sort_order") SELECT "id", "restaurant_id", "category_id", "name", "description", "price_in_cents", "image_url", "badge", "product_type", "sku", "track_inventory", "stock", false, true, false, "is_available", "sort_order" FROM `menu_items`;--> statement-breakpoint
DROP TABLE `menu_items`;--> statement-breakpoint
ALTER TABLE `__new_menu_items` RENAME TO `menu_items`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `menu_items_restaurant_idx` ON `menu_items` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `menu_items_category_idx` ON `menu_items` (`category_id`);--> statement-breakpoint
DROP INDEX `restaurants_owner_unique`;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `business_id` text REFERENCES businesses(id);--> statement-breakpoint
ALTER TABLE `restaurants` ADD `is_primary` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `track_inventory` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `restaurants_owner_idx` ON `restaurants` (`owner_id`);--> statement-breakpoint
CREATE INDEX `restaurants_business_idx` ON `restaurants` (`business_id`);--> statement-breakpoint
ALTER TABLE `menu_categories` ADD `image_url` text;
