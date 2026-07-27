CREATE TABLE `customer_balance_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`order_id` text,
	`created_by_id` text NOT NULL,
	`kind` text NOT NULL,
	`credit_amount` integer DEFAULT 0 NOT NULL,
	`points_amount` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `customer_balance_transactions_customer_idx` ON `customer_balance_transactions` (`customer_id`);--> statement-breakpoint
CREATE INDEX `customer_balance_transactions_order_idx` ON `customer_balance_transactions` (`order_id`);--> statement-breakpoint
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
CREATE TABLE `display_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`created_by_id` text NOT NULL,
	`type` text DEFAULT 'customer_orders' NOT NULL,
	`name` text DEFAULT 'Customer order display' NOT NULL,
	`token_hash` text NOT NULL,
	`token_prefix` text NOT NULL,
	`token_ciphertext` text,
	`revoked_at` integer,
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
	`order_id` text NOT NULL,
	`description` text NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `ledger_transactions_branch_idx` ON `ledger_transactions` (`restaurant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `ledger_transactions_order_unique` ON `ledger_transactions` (`order_id`);--> statement-breakpoint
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
	`order_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`cashier_id` text NOT NULL,
	`register_session_id` text,
	`method` text NOT NULL,
	`kind` text DEFAULT 'payment' NOT NULL,
	`amount` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cashier_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`register_session_id`) REFERENCES `pos_register_sessions`(`id`) ON UPDATE no action ON DELETE set null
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
	`cashier_id` text NOT NULL,
	`register_session_id` text,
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
	`sent_at` integer,
	`paid_at` integer,
	`completed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cashier_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`register_session_id`) REFERENCES `pos_register_sessions`(`id`) ON UPDATE no action ON DELETE set null,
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
CREATE INDEX `orders_customer_idx` ON `orders` (`customer_id`);--> statement-breakpoint
CREATE TABLE `pos_register_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`opened_by_id` text NOT NULL,
	`closed_by_id` text,
	`opening_float` integer DEFAULT 0 NOT NULL,
	`cash_counting_enabled` integer DEFAULT false NOT NULL,
	`cash_in` integer,
	`cash_out` integer,
	`expected_cash` integer,
	`actual_cash` integer,
	`variance` integer,
	`evc_plus_in` integer,
	`evc_plus_out` integer,
	`expected_evc_plus` integer,
	`actual_evc_plus` integer,
	`evc_plus_variance` integer,
	`edahab_in` integer,
	`edahab_out` integer,
	`expected_edahab` integer,
	`actual_edahab` integer,
	`edahab_variance` integer,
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
CREATE TABLE `waitlist_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `waitlist_entries_email_unique` ON `waitlist_entries` (`email`);--> statement-breakpoint
ALTER TABLE `customers` ADD `phone_key` text;--> statement-breakpoint
ALTER TABLE `customers` ADD `credit_balance` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `customers` ADD `loyalty_points` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `customers` ADD `lifetime_loyalty_points` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `customers_restaurant_phone_key_unique` ON `customers` (`restaurant_id`,`phone_key`) WHERE "customers"."phone_key" is not null;--> statement-breakpoint
ALTER TABLE `discounts` ADD `all_branches` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `items` ADD `adjustable_price` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurant_members` ADD `all_branches` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `tax_rate` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `receipt_header` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `receipt_footer` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `loyalty_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `loyalty_points_per_dollar` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `loyalty_redemption_enabled` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `loyalty_bonus_threshold` integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `loyalty_bonus_credit` integer DEFAULT 500 NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `pos_cash_counting_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `time_zone` text DEFAULT 'Africa/Mogadishu' NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `opening_hours` text DEFAULT '{"mon":{"closed":false,"open":"08:00","close":"22:00"},"tue":{"closed":false,"open":"08:00","close":"22:00"},"wed":{"closed":false,"open":"08:00","close":"22:00"},"thu":{"closed":false,"open":"08:00","close":"22:00"},"fri":{"closed":false,"open":"08:00","close":"23:00"},"sat":{"closed":false,"open":"08:00","close":"23:00"},"sun":{"closed":false,"open":"08:00","close":"22:00"}}' NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `use_shared_opening_hours` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `storefront_style` text DEFAULT 'showcase' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `pos_locked` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `pos_actor_user_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `sessions` ADD `pos_locked_at` integer;--> statement-breakpoint
ALTER TABLE `sessions` ADD `pos_unlock_failures` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `pos_unlock_blocked_until` integer;--> statement-breakpoint
CREATE INDEX `sessions_posActorUserId_idx` ON `sessions` (`pos_actor_user_id`);--> statement-breakpoint
ALTER TABLE `users` ADD `pos_pin` text;--> statement-breakpoint
ALTER TABLE `users` ADD `pos_pin_changed_at` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `last_access_branch_id` text;