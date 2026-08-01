PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_customer_order_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text,
	`restaurant_id` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`request_hash` text NOT NULL,
	`order_id` text,
	`status` text DEFAULT 'processing' NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `customer_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_customer_order_requests`("id", "account_id", "restaurant_id", "idempotency_key", "request_hash", "order_id", "status", "expires_at", "created_at", "updated_at") SELECT "id", "account_id", "restaurant_id", "idempotency_key", "request_hash", "order_id", "status", "expires_at", "created_at", "updated_at" FROM `customer_order_requests`;--> statement-breakpoint
DROP TABLE `customer_order_requests`;--> statement-breakpoint
ALTER TABLE `__new_customer_order_requests` RENAME TO `customer_order_requests`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `customer_order_requests_account_restaurant_key_unique` ON `customer_order_requests` (`account_id`,`restaurant_id`,`idempotency_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `customer_order_requests_guest_restaurant_key_unique` ON `customer_order_requests` (`restaurant_id`,`idempotency_key`) WHERE "customer_order_requests"."account_id" is null;--> statement-breakpoint
CREATE INDEX `customer_order_requests_order_idx` ON `customer_order_requests` (`order_id`);--> statement-breakpoint
ALTER TABLE `restaurants` ADD `storefront_brand_color` text DEFAULT '#6B5B95' NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `storefront_accent_color` text DEFAULT '#FF6E61' NOT NULL;--> statement-breakpoint
DELETE FROM `display_tokens` WHERE `revoked_at` IS NOT NULL;--> statement-breakpoint
ALTER TABLE `display_tokens` DROP COLUMN `revoked_at`;
