CREATE TABLE `restaurant_members` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'cashier' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `restaurant_members_restaurant_user_unique` ON `restaurant_members` (`restaurant_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `restaurant_members_user_idx` ON `restaurant_members` (`user_id`);
--> statement-breakpoint
INSERT INTO `restaurant_members` (`id`, `restaurant_id`, `user_id`, `role`)
SELECT `id` || '-owner', `id`, `owner_id`, 'super_admin'
FROM `restaurants`
WHERE `parent_restaurant_id` IS NULL;
