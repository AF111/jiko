ALTER TABLE `product_branches` RENAME TO `item_branches`;--> statement-breakpoint
ALTER TABLE `item_branches` RENAME COLUMN "product_id" TO "item_id";--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_item_branches` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`track_inventory` integer DEFAULT false NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_item_branches`("id", "item_id", "restaurant_id", "track_inventory", "stock") SELECT "id", "item_id", "restaurant_id", "track_inventory", "stock" FROM `item_branches`;--> statement-breakpoint
DROP TABLE `item_branches`;--> statement-breakpoint
ALTER TABLE `__new_item_branches` RENAME TO `item_branches`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `item_branches_item_restaurant_unique` ON `item_branches` (`item_id`,`restaurant_id`);--> statement-breakpoint
CREATE INDEX `item_branches_restaurant_idx` ON `item_branches` (`restaurant_id`);--> statement-breakpoint
CREATE TABLE `__new_variants` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`item_id` text NOT NULL,
	`name` text NOT NULL,
	`sku` text DEFAULT '' NOT NULL,
	`cost_price` integer DEFAULT 0 NOT NULL,
	`sale_price` integer NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`is_available` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_variants`("id", "restaurant_id", "item_id", "name", "sku", "cost_price", "sale_price", "stock", "is_available") SELECT "id", "restaurant_id", "product_id", "name", "sku", "cost_price", "sale_price", "stock", "is_available" FROM `variants`;--> statement-breakpoint
DROP TABLE `variants`;--> statement-breakpoint
ALTER TABLE `__new_variants` RENAME TO `variants`;--> statement-breakpoint
CREATE INDEX `variants_restaurant_idx` ON `variants` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `variants_item_idx` ON `variants` (`item_id`);
