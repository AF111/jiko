-- Terminal identity and cashier identity are independent of Better Auth
-- management sessions. Rebuild this SQLite table instead of using DROP COLUMN:
-- the legacy actor column is part of a foreign-key constraint and D1 rejects
-- dropping a constrained column in place.
CREATE TABLE `sessions_online_pos` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
INSERT INTO `sessions_online_pos` (
	`id`, `expires_at`, `token`, `created_at`, `updated_at`, `ip_address`, `user_agent`, `user_id`
)
SELECT
	`id`, `expires_at`, `token`, `created_at`, `updated_at`, `ip_address`, `user_agent`, `user_id`
FROM `sessions`;
DROP TABLE `sessions`;
ALTER TABLE `sessions_online_pos` RENAME TO `sessions`;
CREATE UNIQUE INDEX `sessions_token_unique` ON `sessions` (`token`);
CREATE INDEX `sessions_userId_idx` ON `sessions` (`user_id`);
