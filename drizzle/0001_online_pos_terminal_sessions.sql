-- Online-first POS migration. Existing terminal/device credentials are
-- intentionally invalidated and cashiers must set a new hashed PIN.
ALTER TABLE `pos_register_sessions` ADD `terminal_id` text REFERENCES `pos_terminals`(`id`) ON UPDATE no action ON DELETE set null;
CREATE INDEX `pos_register_sessions_terminal_idx` ON `pos_register_sessions` (`terminal_id`);

CREATE TABLE `pos_terminal_activation_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	`request_token_hash` text NOT NULL,
	`activation_code_hash` text NOT NULL,
	`activation_code_ciphertext` text NOT NULL,
	`terminal_id` text REFERENCES `pos_terminals`(`id`) ON UPDATE no action ON DELETE set null,
	`requested_name` text DEFAULT 'POS terminal' NOT NULL,
	`device_metadata` text DEFAULT '{}' NOT NULL,
	`user_agent` text DEFAULT '' NOT NULL,
	`client_ip_hash` text DEFAULT '' NOT NULL,
	`expires_at` integer NOT NULL,
	`claimed_at` integer,
	`revoked_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
CREATE UNIQUE INDEX `pos_terminal_activation_requests_token_unique` ON `pos_terminal_activation_requests` (`request_token_hash`);
CREATE UNIQUE INDEX `pos_terminal_activation_requests_code_unique` ON `pos_terminal_activation_requests` (`activation_code_hash`);
CREATE INDEX `pos_terminal_activation_requests_restaurant_idx` ON `pos_terminal_activation_requests` (`restaurant_id`);
CREATE INDEX `pos_terminal_activation_requests_expiry_idx` ON `pos_terminal_activation_requests` (`expires_at`);

CREATE TABLE `pos_cashier_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`terminal_id` text NOT NULL REFERENCES `pos_terminals`(`id`) ON UPDATE no action ON DELETE cascade,
	`restaurant_id` text NOT NULL REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	`cashier_id` text NOT NULL REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	`register_session_id` text REFERENCES `pos_register_sessions`(`id`) ON UPDATE no action ON DELETE set null,
	`token_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer
);
CREATE UNIQUE INDEX `pos_cashier_sessions_token_hash_unique` ON `pos_cashier_sessions` (`token_hash`);
CREATE INDEX `pos_cashier_sessions_terminal_idx` ON `pos_cashier_sessions` (`terminal_id`);
CREATE INDEX `pos_cashier_sessions_cashier_idx` ON `pos_cashier_sessions` (`cashier_id`);
CREATE INDEX `pos_cashier_sessions_expiry_idx` ON `pos_cashier_sessions` (`expires_at`);

CREATE TABLE `pos_cashier_login_attempts` (
	`terminal_id` text PRIMARY KEY NOT NULL REFERENCES `pos_terminals`(`id`) ON UPDATE no action ON DELETE cascade,
	`failure_count` integer DEFAULT 0 NOT NULL,
	`window_started_at` integer NOT NULL,
	`last_failed_at` integer NOT NULL,
	`blocked_until` integer
);
CREATE INDEX `pos_cashier_login_attempts_blocked_idx` ON `pos_cashier_login_attempts` (`blocked_until`);

-- Legacy POS PINs were plaintext. Clear them rather than carrying that
-- security debt forward; administrators issue a new PIN on the next login.
UPDATE `users` SET `pos_pin` = NULL, `pos_pin_changed_at` = NULL;
UPDATE `pos_device_registrations` SET `revoked_at` = coalesce(`revoked_at`, cast(unixepoch('subsecond') * 1000 as integer));
DROP TABLE IF EXISTS `pos_device_activation_attempts`;
