CREATE TABLE `display_login_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`display_token_id` text NOT NULL,
	`ip_hash` text NOT NULL,
	`attempted_at` integer NOT NULL,
	FOREIGN KEY (`display_token_id`) REFERENCES `display_tokens`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `display_login_attempts_token_ip_time_idx` ON `display_login_attempts` (`display_token_id`,`ip_hash`,`attempted_at`);--> statement-breakpoint
CREATE TABLE `display_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`display_token_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`idle_expires_at` integer NOT NULL,
	FOREIGN KEY (`display_token_id`) REFERENCES `display_tokens`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `display_sessions_hash_unique` ON `display_sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `display_sessions_display_token_idx` ON `display_sessions` (`display_token_id`);--> statement-breakpoint
CREATE INDEX `display_sessions_expiry_idx` ON `display_sessions` (`idle_expires_at`);--> statement-breakpoint
ALTER TABLE `customers` ADD `email_key` text;--> statement-breakpoint
UPDATE `customers`
SET `email_key` = lower(trim(`email`))
WHERE trim(`phone`) = ''
	AND trim(`email`) <> ''
	AND `id` = (
		SELECT min(`candidate`.`id`)
		FROM `customers` AS `candidate`
		WHERE `candidate`.`restaurant_id` = `customers`.`restaurant_id`
			AND trim(`candidate`.`phone`) = ''
			AND lower(trim(`candidate`.`email`)) = lower(trim(`customers`.`email`))
	);--> statement-breakpoint
CREATE UNIQUE INDEX `customers_restaurant_email_key_unique` ON `customers` (`restaurant_id`,`email_key`) WHERE "customers"."email_key" is not null;--> statement-breakpoint
ALTER TABLE `display_tokens` ADD `password_hash` text;--> statement-breakpoint
ALTER TABLE `display_tokens` ADD `password_ciphertext` text;--> statement-breakpoint
ALTER TABLE `display_tokens` ADD `password_updated_at` integer;
