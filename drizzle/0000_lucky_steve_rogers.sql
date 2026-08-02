CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`branch_id` text,
	`actor_user_id` text,
	`actor_type` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text,
	`metadata` text DEFAULT '{}' NOT NULL,
	`ip_hash` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `audit_logs_restaurant_created_idx` ON `audit_logs` (`restaurant_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_logs_branch_created_idx` ON `audit_logs` (`branch_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_logs_actor_created_idx` ON `audit_logs` (`actor_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_logs_entity_created_idx` ON `audit_logs` (`entity_type`,`entity_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '{"en":""}' NOT NULL,
	`code` text DEFAULT '' NOT NULL,
	`slug` text NOT NULL,
	`image_url` text,
	`image_blur_hash` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `categories_restaurant_idx` ON `categories` (`restaurant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `categories_restaurant_english_name_unique` ON `categories` (`restaurant_id`,lower(trim("name" ->> '$.en')));--> statement-breakpoint
CREATE UNIQUE INDEX `categories_restaurant_slug_unique` ON `categories` (`restaurant_id`,`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `categories_restaurant_code_unique` ON `categories` (`restaurant_id`,`code`);--> statement-breakpoint
CREATE TABLE `customer_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`phone_e164` text NOT NULL,
	`display_name` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`phone_verified_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customer_accounts_phone_unique` ON `customer_accounts` (`phone_e164`);--> statement-breakpoint
CREATE TABLE `customer_balance_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`order_id` text,
	`created_by_id` text,
	`actor_type` text DEFAULT 'staff' NOT NULL,
	`kind` text NOT NULL,
	`credit_amount` integer DEFAULT 0 NOT NULL,
	`points_amount` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `customer_balance_transactions_customer_idx` ON `customer_balance_transactions` (`customer_id`);--> statement-breakpoint
CREATE INDEX `customer_balance_transactions_order_idx` ON `customer_balance_transactions` (`order_id`);--> statement-breakpoint
CREATE TABLE `customer_order_requests` (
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
CREATE UNIQUE INDEX `customer_order_requests_account_restaurant_key_unique` ON `customer_order_requests` (`account_id`,`restaurant_id`,`idempotency_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `customer_order_requests_guest_restaurant_key_unique` ON `customer_order_requests` (`restaurant_id`,`idempotency_key`) WHERE "customer_order_requests"."account_id" is null;--> statement-breakpoint
CREATE INDEX `customer_order_requests_order_idx` ON `customer_order_requests` (`order_id`);--> statement-breakpoint
CREATE TABLE `customer_otp_challenges` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`phone_key` text NOT NULL,
	`code_hash` text NOT NULL,
	`request_ip_hash` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `customer_otp_restaurant_phone_created_idx` ON `customer_otp_challenges` (`restaurant_id`,`phone_key`,`created_at`);--> statement-breakpoint
CREATE INDEX `customer_otp_ip_created_idx` ON `customer_otp_challenges` (`request_ip_hash`,`created_at`);--> statement-breakpoint
CREATE TABLE `customer_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`idle_expires_at` integer NOT NULL,
	`absolute_expires_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`revoked_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `customer_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customer_sessions_token_hash_unique` ON `customer_sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `customer_sessions_account_idx` ON `customer_sessions` (`account_id`);--> statement-breakpoint
CREATE INDEX `customer_sessions_expiry_idx` ON `customer_sessions` (`idle_expires_at`);--> statement-breakpoint
CREATE TABLE `customers` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`account_id` text,
	`created_by_user_id` text,
	`name` text NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`phone_key` text,
	`email_key` text,
	`notes` text DEFAULT '' NOT NULL,
	`order_count` integer DEFAULT 0 NOT NULL,
	`total_spent_in_cents` integer DEFAULT 0 NOT NULL,
	`credit_balance` integer DEFAULT 0 NOT NULL,
	`loyalty_points` integer DEFAULT 0 NOT NULL,
	`lifetime_loyalty_points` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`banned_at` integer,
	`banned_by_user_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `customer_accounts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`banned_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "customers_credit_balance_non_negative" CHECK("customers"."credit_balance" >= 0),
	CONSTRAINT "customers_loyalty_points_non_negative" CHECK("customers"."loyalty_points" >= 0)
);
--> statement-breakpoint
CREATE INDEX `customers_restaurant_idx` ON `customers` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `customers_created_by_user_idx` ON `customers` (`created_by_user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `customers_restaurant_phone_key_unique` ON `customers` (`restaurant_id`,`phone_key`) WHERE "customers"."phone_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `customers_restaurant_email_key_unique` ON `customers` (`restaurant_id`,`email_key`) WHERE "customers"."email_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `customers_restaurant_account_unique` ON `customers` (`restaurant_id`,`account_id`) WHERE "customers"."account_id" is not null;--> statement-breakpoint
CREATE TABLE `daily_order_sequences` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`order_date` text NOT NULL,
	`last_number` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `daily_order_sequences_branch_date_unique` ON `daily_order_sequences` (`restaurant_id`,`order_date`);--> statement-breakpoint
CREATE TABLE `dining_floors` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `dining_floors_restaurant_idx` ON `dining_floors` (`restaurant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `dining_floors_restaurant_name_unique` ON `dining_floors` (`restaurant_id`,`name`);--> statement-breakpoint
CREATE TABLE `dining_tables` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`floor_id` text NOT NULL,
	`name` text NOT NULL,
	`seats` integer DEFAULT 2 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`floor_id`) REFERENCES `dining_floors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `dining_tables_restaurant_idx` ON `dining_tables` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `dining_tables_floor_idx` ON `dining_tables` (`floor_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `dining_tables_floor_name_unique` ON `dining_tables` (`floor_id`,`name`);--> statement-breakpoint
CREATE TABLE `discount_branches` (
	`id` text PRIMARY KEY NOT NULL,
	`discount_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	FOREIGN KEY (`discount_id`) REFERENCES `discounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `discount_branches_discount_restaurant_unique` ON `discount_branches` (`discount_id`,`restaurant_id`);--> statement-breakpoint
CREATE INDEX `discount_branches_discount_idx` ON `discount_branches` (`discount_id`);--> statement-breakpoint
CREATE INDEX `discount_branches_restaurant_idx` ON `discount_branches` (`restaurant_id`);--> statement-breakpoint
CREATE TABLE `discounts` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`type` text NOT NULL,
	`value` integer NOT NULL,
	`all_branches` integer DEFAULT true NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`usage_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `discounts_restaurant_idx` ON `discounts` (`restaurant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `discounts_restaurant_code_unique` ON `discounts` (`restaurant_id`,`code`);--> statement-breakpoint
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
CREATE TABLE `display_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`created_by_id` text NOT NULL,
	`type` text DEFAULT 'customer_orders' NOT NULL,
	`name` text DEFAULT 'Customer order display' NOT NULL,
	`token_hash` text NOT NULL,
	`token_prefix` text NOT NULL,
	`token_ciphertext` text,
	`password_hash` text,
	`password_ciphertext` text,
	`password_updated_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `display_tokens_hash_unique` ON `display_tokens` (`token_hash`);--> statement-breakpoint
CREATE INDEX `display_tokens_branch_idx` ON `display_tokens` (`restaurant_id`);--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`created_by_id` text NOT NULL,
	`category` text NOT NULL,
	`description` text NOT NULL,
	`amount` integer NOT NULL,
	`expense_date` text NOT NULL,
	`payee` text DEFAULT '' NOT NULL,
	`payment_method` text DEFAULT 'cash' NOT NULL,
	`reference` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`receipt_url` text,
	`voided_at` integer,
	`voided_by_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`voided_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `expenses_branch_date_idx` ON `expenses` (`restaurant_id`,`expense_date`);--> statement-breakpoint
CREATE INDEX `expenses_category_idx` ON `expenses` (`category`);--> statement-breakpoint
CREATE INDEX `expenses_created_by_idx` ON `expenses` (`created_by_id`);--> statement-breakpoint
CREATE INDEX `expenses_voided_idx` ON `expenses` (`voided_at`);--> statement-breakpoint
CREATE TABLE `item_branches` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`track_inventory` integer DEFAULT false NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`is_available` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `item_branches_item_restaurant_unique` ON `item_branches` (`item_id`,`restaurant_id`);--> statement-breakpoint
CREATE INDEX `item_branches_restaurant_idx` ON `item_branches` (`restaurant_id`);--> statement-breakpoint
CREATE TABLE `item_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`category_id` text NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `item_categories_item_category_unique` ON `item_categories` (`item_id`,`category_id`);--> statement-breakpoint
CREATE INDEX `item_categories_category_idx` ON `item_categories` (`category_id`);--> statement-breakpoint
CREATE TABLE `items` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`category_id` text,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text DEFAULT '{"en":""}' NOT NULL,
	`cost_price` integer DEFAULT 0 NOT NULL,
	`sale_price` integer NOT NULL,
	`image_url` text,
	`image_blur_hash` text,
	`badge` text,
	`adjustable_price` integer DEFAULT false NOT NULL,
	`track_inventory` integer DEFAULT false NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`online_ordering_enabled` integer DEFAULT false NOT NULL,
	`is_visible` integer DEFAULT true NOT NULL,
	`is_out_of_stock` integer DEFAULT false NOT NULL,
	`is_available` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `items_restaurant_idx` ON `items` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `items_category_idx` ON `items` (`category_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `items_restaurant_english_name_unique` ON `items` (`restaurant_id`,lower(trim("name" ->> '$.en')));--> statement-breakpoint
CREATE UNIQUE INDEX `items_restaurant_slug_unique` ON `items` (`restaurant_id`,`slug`);--> statement-breakpoint
CREATE TABLE `ledger_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`transaction_id` text NOT NULL,
	`account_code` text NOT NULL,
	`debit` integer DEFAULT 0 NOT NULL,
	`credit` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`transaction_id`) REFERENCES `ledger_transactions`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `ledger_entries_transaction_idx` ON `ledger_entries` (`transaction_id`);--> statement-breakpoint
CREATE TABLE `ledger_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`order_id` text,
	`description` text NOT NULL,
	`created_by_id` text,
	`actor_type` text DEFAULT 'staff' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ledger_transactions_branch_idx` ON `ledger_transactions` (`restaurant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `ledger_transactions_order_unique` ON `ledger_transactions` (`order_id`) WHERE "ledger_transactions"."order_id" is not null;--> statement-breakpoint
CREATE TABLE `notification_reads` (
	`id` text PRIMARY KEY NOT NULL,
	`notification_id` text NOT NULL,
	`user_id` text NOT NULL,
	`read_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`notification_id`) REFERENCES `notifications`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_reads_notification_user_unique` ON `notification_reads` (`notification_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `notification_reads_user_read_idx` ON `notification_reads` (`user_id`,`read_at`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`branch_id` text,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`entity_type` text,
	`entity_id` text,
	`data` text DEFAULT '{}' NOT NULL,
	`dedupe_key` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `notifications_restaurant_created_idx` ON `notifications` (`restaurant_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `notifications_branch_created_idx` ON `notifications` (`branch_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_restaurant_dedupe_unique` ON `notifications` (`restaurant_id`,`dedupe_key`) WHERE "notifications"."dedupe_key" is not null;--> statement-breakpoint
CREATE TABLE `order_line_modifiers` (
	`id` text PRIMARY KEY NOT NULL,
	`order_line_id` text NOT NULL,
	`variant_id` text,
	`group_name` text NOT NULL,
	`variant_name` text NOT NULL,
	`price` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`order_line_id`) REFERENCES `order_lines`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`variant_id`) REFERENCES `variants`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `order_line_modifiers_line_idx` ON `order_line_modifiers` (`order_line_id`);--> statement-breakpoint
CREATE TABLE `order_line_refunds` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`order_line_id` text NOT NULL,
	`refund_id` text,
	`restaurant_id` text NOT NULL,
	`cashier_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`amount` integer NOT NULL,
	`destination` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`order_line_id`) REFERENCES `order_lines`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`refund_id`) REFERENCES `order_refunds`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cashier_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `order_line_refunds_order_idx` ON `order_line_refunds` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_line_refunds_line_idx` ON `order_line_refunds` (`order_line_id`);--> statement-breakpoint
CREATE TABLE `order_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`item_id` text,
	`item_name` text NOT NULL,
	`quantity` integer NOT NULL,
	`base_price` integer NOT NULL,
	`unit_cost` integer DEFAULT 0 NOT NULL,
	`unit_price` integer NOT NULL,
	`price_override` integer,
	`inventory_tracked` integer DEFAULT false NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`line_total` integer NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `order_lines_order_idx` ON `order_lines` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_lines_item_idx` ON `order_lines` (`item_id`);--> statement-breakpoint
CREATE TABLE `order_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text,
	`restaurant_id` text NOT NULL,
	`cashier_id` text,
	`register_session_id` text,
	`payment_configuration_id` text,
	`payment_account_id` text,
	`payment_account_snapshot` text,
	`method` text NOT NULL,
	`kind` text DEFAULT 'payment' NOT NULL,
	`amount` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cashier_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`register_session_id`) REFERENCES `pos_register_sessions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`payment_configuration_id`) REFERENCES `restaurant_payment_methods`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`payment_account_id`) REFERENCES `restaurant_payment_accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `order_payments_order_idx` ON `order_payments` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_payments_branch_idx` ON `order_payments` (`restaurant_id`);--> statement-breakpoint
CREATE TABLE `order_refunds` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`cashier_id` text NOT NULL,
	`register_session_id` text,
	`amount` integer NOT NULL,
	`destination` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cashier_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`register_session_id`) REFERENCES `pos_register_sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `order_refunds_order_idx` ON `order_refunds` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_refunds_branch_idx` ON `order_refunds` (`restaurant_id`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`cashier_id` text,
	`register_session_id` text,
	`terminal_id` text,
	`customer_id` text,
	`floor_id` text,
	`table_id` text,
	`order_date` text NOT NULL,
	`order_number` integer NOT NULL,
	`order_ref` text,
	`alias` text,
	`source` text DEFAULT 'pos' NOT NULL,
	`customer_phone` text DEFAULT '' NOT NULL,
	`delivery_address` text DEFAULT '' NOT NULL,
	`type` text DEFAULT 'dine_in' NOT NULL,
	`workflow` text DEFAULT 'pay_later' NOT NULL,
	`status` text DEFAULT 'held' NOT NULL,
	`kitchen_status` text,
	`payment_status` text DEFAULT 'unpaid' NOT NULL,
	`payment_method` text,
	`requested_payment_provider` text,
	`notes` text DEFAULT '' NOT NULL,
	`kitchen_notes` text DEFAULT '' NOT NULL,
	`subtotal` integer DEFAULT 0 NOT NULL,
	`discount_id` text,
	`discount_code` text,
	`discount_amount` integer DEFAULT 0 NOT NULL,
	`tax_amount` integer DEFAULT 0 NOT NULL,
	`total` integer DEFAULT 0 NOT NULL,
	`refunded_amount` integer DEFAULT 0 NOT NULL,
	`inventory_committed` integer DEFAULT false NOT NULL,
	`scheduled_for` integer,
	`sent_at` integer,
	`paid_at` integer,
	`completed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cashier_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`register_session_id`) REFERENCES `pos_register_sessions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`terminal_id`) REFERENCES `pos_terminals`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`floor_id`) REFERENCES `dining_floors`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`table_id`) REFERENCES `dining_tables`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`discount_id`) REFERENCES `discounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_branch_date_number_unique` ON `orders` (`restaurant_id`,`order_date`,`order_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `orders_branch_ref_unique` ON `orders` (`restaurant_id`,`order_ref`);--> statement-breakpoint
CREATE INDEX `orders_branch_status_idx` ON `orders` (`restaurant_id`,`status`);--> statement-breakpoint
CREATE INDEX `orders_cashier_idx` ON `orders` (`cashier_id`);--> statement-breakpoint
CREATE INDEX `orders_terminal_idx` ON `orders` (`terminal_id`);--> statement-breakpoint
CREATE INDEX `orders_customer_idx` ON `orders` (`customer_id`);--> statement-breakpoint
CREATE TABLE `payment_intents` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`payment_configuration_id` text,
	`payment_account_id` text,
	`payment_account_snapshot` text,
	`provider` text NOT NULL,
	`amount` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`reference` text NOT NULL,
	`instruction` text NOT NULL,
	`expires_at` integer,
	`confirmed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`payment_configuration_id`) REFERENCES `restaurant_payment_methods`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`payment_account_id`) REFERENCES `restaurant_payment_accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `payment_intents_order_idx` ON `payment_intents` (`order_id`);--> statement-breakpoint
CREATE INDEX `payment_intents_branch_status_idx` ON `payment_intents` (`restaurant_id`,`status`);--> statement-breakpoint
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
	`device_type` text DEFAULT 'unknown' NOT NULL,
	`platform` text DEFAULT 'Unknown' NOT NULL,
	`platform_version` text DEFAULT '' NOT NULL,
	`browser` text DEFAULT 'Unknown' NOT NULL,
	`browser_version` text DEFAULT '' NOT NULL,
	`model` text DEFAULT '' NOT NULL,
	`user_agent` text DEFAULT '' NOT NULL,
	`client_ip_hash` text DEFAULT '' NOT NULL,
	`client_metadata` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`terminal_id`) REFERENCES `pos_terminals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pos_device_registrations_token_hash_unique` ON `pos_device_registrations` (`token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `pos_device_registrations_terminal_active_unique` ON `pos_device_registrations` (`terminal_id`) WHERE "pos_device_registrations"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX `pos_device_registrations_expiry_idx` ON `pos_device_registrations` (`expires_at`);--> statement-breakpoint
CREATE TABLE `pos_register_reconciliations` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`payment_configuration_id` text,
	`payment_account_id` text,
	`provider` text NOT NULL,
	`reconciliation_key` text NOT NULL,
	`label` text NOT NULL,
	`account_snapshot` text,
	`opening_amount` integer DEFAULT 0 NOT NULL,
	`incoming` integer DEFAULT 0 NOT NULL,
	`outgoing` integer DEFAULT 0 NOT NULL,
	`expected` integer DEFAULT 0 NOT NULL,
	`actual` integer,
	`variance` integer,
	FOREIGN KEY (`session_id`) REFERENCES `pos_register_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`payment_configuration_id`) REFERENCES `restaurant_payment_methods`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`payment_account_id`) REFERENCES `restaurant_payment_accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pos_register_reconciliations_session_key_unique` ON `pos_register_reconciliations` (`session_id`,`reconciliation_key`);--> statement-breakpoint
CREATE INDEX `pos_register_reconciliations_session_idx` ON `pos_register_reconciliations` (`session_id`);--> statement-breakpoint
CREATE INDEX `pos_register_reconciliations_account_idx` ON `pos_register_reconciliations` (`payment_account_id`);--> statement-breakpoint
CREATE TABLE `pos_register_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`opened_by_id` text NOT NULL,
	`closed_by_id` text,
	`opening_float` integer DEFAULT 0 NOT NULL,
	`cash_counting_enabled` integer DEFAULT false NOT NULL,
	`expected_total` integer,
	`actual_total` integer,
	`total_variance` integer,
	`status` text DEFAULT 'open' NOT NULL,
	`opened_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`closed_at` integer,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`opened_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`closed_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `pos_register_sessions_branch_idx` ON `pos_register_sessions` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `pos_register_sessions_opened_by_idx` ON `pos_register_sessions` (`opened_by_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `pos_register_sessions_unique_open_cashier` ON `pos_register_sessions` (`restaurant_id`,`opened_by_id`) WHERE "pos_register_sessions"."status" = 'open';--> statement-breakpoint
CREATE TABLE `pos_terminals` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`created_by_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`activation_code_hash` text NOT NULL,
	`activation_code_ciphertext` text,
	`activation_code_expires_at` integer NOT NULL,
	`activation_code_used_at` integer,
	`deleted_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pos_terminals_activation_code_hash_unique` ON `pos_terminals` (`activation_code_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `pos_terminals_restaurant_code_unique` ON `pos_terminals` (`restaurant_id`,lower(trim("code")));--> statement-breakpoint
CREATE INDEX `pos_terminals_branch_idx` ON `pos_terminals` (`branch_id`);--> statement-breakpoint
CREATE TABLE `restaurant_help_channels` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`type` text NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`value` text NOT NULL,
	`message` text DEFAULT '' NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `restaurant_help_channels_restaurant_sort_idx` ON `restaurant_help_channels` (`restaurant_id`,`sort_order`);--> statement-breakpoint
CREATE UNIQUE INDEX `restaurant_help_channels_restaurant_type_value_unique` ON `restaurant_help_channels` (`restaurant_id`,`type`,`value`);--> statement-breakpoint
CREATE TABLE `restaurant_member_branches` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `restaurant_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `restaurant_member_branches_member_restaurant_unique` ON `restaurant_member_branches` (`member_id`,`restaurant_id`);--> statement-breakpoint
CREATE INDEX `restaurant_member_branches_member_idx` ON `restaurant_member_branches` (`member_id`);--> statement-breakpoint
CREATE INDEX `restaurant_member_branches_restaurant_idx` ON `restaurant_member_branches` (`restaurant_id`);--> statement-breakpoint
CREATE TABLE `restaurant_members` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'cashier' NOT NULL,
	`all_branches` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `restaurant_members_restaurant_user_unique` ON `restaurant_members` (`restaurant_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `restaurant_members_user_idx` ON `restaurant_members` (`user_id`);--> statement-breakpoint
CREATE TABLE `restaurant_payment_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`payment_method_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`label` text NOT NULL,
	`configuration` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`payment_method_id`) REFERENCES `restaurant_payment_methods`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `restaurant_payment_accounts_method_idx` ON `restaurant_payment_accounts` (`payment_method_id`);--> statement-breakpoint
CREATE INDEX `restaurant_payment_accounts_restaurant_idx` ON `restaurant_payment_accounts` (`restaurant_id`);--> statement-breakpoint
CREATE TABLE `restaurant_payment_methods` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`provider` text NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`configuration` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `restaurant_payment_methods_restaurant_provider_unique` ON `restaurant_payment_methods` (`restaurant_id`,`provider`);--> statement-breakpoint
CREATE INDEX `restaurant_payment_methods_restaurant_idx` ON `restaurant_payment_methods` (`restaurant_id`);--> statement-breakpoint
CREATE TABLE `restaurants` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`parent_restaurant_id` text,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text DEFAULT '{"en":""}' NOT NULL,
	`logo_url` text,
	`cover_url` text,
	`address` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`website` text DEFAULT '' NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`tax_rate` integer DEFAULT 0 NOT NULL,
	`receipt_header` text DEFAULT '' NOT NULL,
	`receipt_footer` text DEFAULT '' NOT NULL,
	`loyalty_enabled` integer DEFAULT false NOT NULL,
	`loyalty_points_per_dollar` integer DEFAULT 1 NOT NULL,
	`loyalty_redemption_enabled` integer DEFAULT true NOT NULL,
	`loyalty_bonus_threshold` integer DEFAULT 100 NOT NULL,
	`loyalty_bonus_credit` integer DEFAULT 500 NOT NULL,
	`is_primary` integer DEFAULT false NOT NULL,
	`track_inventory` integer DEFAULT false NOT NULL,
	`pos_cash_counting_enabled` integer DEFAULT false NOT NULL,
	`time_zone` text DEFAULT 'Africa/Mogadishu' NOT NULL,
	`time_format` text DEFAULT '24h' NOT NULL,
	`opening_hours` text DEFAULT '{"mon":{"closed":false,"open":"08:00","close":"22:00"},"tue":{"closed":false,"open":"08:00","close":"22:00"},"wed":{"closed":false,"open":"08:00","close":"22:00"},"thu":{"closed":false,"open":"08:00","close":"22:00"},"fri":{"closed":false,"open":"08:00","close":"23:00"},"sat":{"closed":false,"open":"08:00","close":"23:00"},"sun":{"closed":false,"open":"08:00","close":"22:00"}}' NOT NULL,
	`use_shared_opening_hours` integer DEFAULT true NOT NULL,
	`is_published` integer DEFAULT true NOT NULL,
	`disabled_at` integer,
	`storefront_style` text DEFAULT 'showcase' NOT NULL,
	`storefront_brand_color` text DEFAULT '#6B5B95' NOT NULL,
	`storefront_accent_color` text DEFAULT '#FF6E61' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `restaurants_parent_slug_unique` ON `restaurants` (`parent_restaurant_id`,`slug`);--> statement-breakpoint
CREATE INDEX `restaurants_owner_idx` ON `restaurants` (`owner_id`);--> statement-breakpoint
CREATE INDEX `restaurants_parent_idx` ON `restaurants` (`parent_restaurant_id`);--> statement-breakpoint
CREATE TABLE `variant_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`item_id` text NOT NULL,
	`name` text NOT NULL,
	`display_type` text DEFAULT 'pills' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `variant_groups_restaurant_idx` ON `variant_groups` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `variant_groups_item_idx` ON `variant_groups` (`item_id`);--> statement-breakpoint
CREATE TABLE `variants` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`item_id` text NOT NULL,
	`group_id` text NOT NULL,
	`name` text NOT NULL,
	`cost_price` integer,
	`sale_price` integer,
	`is_addon_price` integer DEFAULT false NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`is_available` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`group_id`) REFERENCES `variant_groups`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `variants_restaurant_idx` ON `variants` (`restaurant_id`);--> statement-breakpoint
CREATE INDEX `variants_item_idx` ON `variants` (`item_id`);--> statement-breakpoint
CREATE INDEX `variants_group_idx` ON `variants` (`group_id`);--> statement-breakpoint
CREATE TABLE `waitlist_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `waitlist_entries_email_unique` ON `waitlist_entries` (`email`);--> statement-breakpoint
CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `accounts_userId_idx` ON `accounts` (`user_id`);--> statement-breakpoint
CREATE TABLE `apikeys` (
	`id` text PRIMARY KEY NOT NULL,
	`config_id` text DEFAULT 'default' NOT NULL,
	`name` text,
	`start` text,
	`reference_id` text NOT NULL,
	`prefix` text,
	`key` text NOT NULL,
	`refill_interval` integer,
	`refill_amount` integer,
	`last_refill_at` integer,
	`enabled` integer DEFAULT true,
	`rate_limit_enabled` integer DEFAULT true,
	`rate_limit_time_window` integer DEFAULT 60000,
	`rate_limit_max` integer DEFAULT 120,
	`request_count` integer DEFAULT 0,
	`remaining` integer,
	`last_request` integer,
	`expires_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`permissions` text,
	`metadata` text
);
--> statement-breakpoint
CREATE INDEX `apikeys_configId_idx` ON `apikeys` (`config_id`);--> statement-breakpoint
CREATE INDEX `apikeys_referenceId_idx` ON `apikeys` (`reference_id`);--> statement-breakpoint
CREATE INDEX `apikeys_key_idx` ON `apikeys` (`key`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	`pos_locked` integer DEFAULT false NOT NULL,
	`pos_actor_user_id` text,
	`pos_locked_at` integer,
	`pos_unlock_failures` integer DEFAULT 0 NOT NULL,
	`pos_unlock_blocked_until` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`pos_actor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_unique` ON `sessions` (`token`);--> statement-breakpoint
CREATE INDEX `sessions_userId_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sessions_posActorUserId_idx` ON `sessions` (`pos_actor_user_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`pos_pin` text,
	`pos_pin_changed_at` integer,
	`last_access_branch_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verifications_identifier_idx` ON `verifications` (`identifier`);