CREATE TABLE `pos_device_activation_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`ip_hash` text NOT NULL,
	`attempted_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `pos_device_activation_attempts_ip_time_idx` ON `pos_device_activation_attempts` (`ip_hash`,`attempted_at`);--> statement-breakpoint
CREATE TABLE `pos_device_registrations` (
	`id` text PRIMARY KEY NOT NULL,
	`terminal_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	FOREIGN KEY (`terminal_id`) REFERENCES `pos_terminals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pos_device_registrations_token_hash_unique` ON `pos_device_registrations` (`token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `pos_device_registrations_terminal_active_unique` ON `pos_device_registrations` (`terminal_id`) WHERE "pos_device_registrations"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX `pos_device_registrations_expiry_idx` ON `pos_device_registrations` (`expires_at`);--> statement-breakpoint
CREATE TABLE `pos_terminals` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`created_by_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`activation_code_hash` text NOT NULL,
	`activation_code_expires_at` integer NOT NULL,
	`activation_code_used_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pos_terminals_activation_code_hash_unique` ON `pos_terminals` (`activation_code_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `pos_terminals_restaurant_code_unique` ON `pos_terminals` (`restaurant_id`,lower(trim("code")));--> statement-breakpoint
CREATE INDEX `pos_terminals_branch_idx` ON `pos_terminals` (`branch_id`);