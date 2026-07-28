DROP INDEX `menu_categories_restaurant_idx`;--> statement-breakpoint
CREATE INDEX `categories_restaurant_idx` ON `categories` (`restaurant_id`);--> statement-breakpoint
DROP INDEX `menu_items_restaurant_idx`;--> statement-breakpoint
DROP INDEX `menu_items_category_idx`;--> statement-breakpoint
CREATE INDEX `items_restaurant_idx` ON `items` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `items_category_idx` ON `items` (`category_id`);