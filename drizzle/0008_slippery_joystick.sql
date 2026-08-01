ALTER TABLE `customers` ADD `created_by_user_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `customers` ADD `status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `customers` ADD `banned_at` integer;--> statement-breakpoint
ALTER TABLE `customers` ADD `banned_by_user_id` text REFERENCES users(id);--> statement-breakpoint
CREATE INDEX `customers_created_by_user_idx` ON `customers` (`created_by_user_id`);