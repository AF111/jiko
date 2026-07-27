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
CREATE TABLE `customer_order_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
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
CREATE TABLE `payment_intents` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`payment_configuration_id` text,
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
	FOREIGN KEY (`payment_configuration_id`) REFERENCES `restaurant_payment_methods`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `payment_intents_order_idx` ON `payment_intents` (`order_id`);--> statement-breakpoint
CREATE INDEX `payment_intents_branch_status_idx` ON `payment_intents` (`restaurant_id`,`status`);--> statement-breakpoint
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
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_customer_balance_transactions` (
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
INSERT INTO `__new_customer_balance_transactions`("id", "restaurant_id", "customer_id", "order_id", "created_by_id", "actor_type", "kind", "credit_amount", "points_amount", "note", "created_at") SELECT "id", "restaurant_id", "customer_id", "order_id", "created_by_id", 'staff', "kind", "credit_amount", "points_amount", "note", "created_at" FROM `customer_balance_transactions`;--> statement-breakpoint
DROP TABLE `customer_balance_transactions`;--> statement-breakpoint
ALTER TABLE `__new_customer_balance_transactions` RENAME TO `customer_balance_transactions`;--> statement-breakpoint
CREATE INDEX `customer_balance_transactions_customer_idx` ON `customer_balance_transactions` (`customer_id`);--> statement-breakpoint
CREATE INDEX `customer_balance_transactions_order_idx` ON `customer_balance_transactions` (`order_id`);--> statement-breakpoint
CREATE TABLE `__new_ledger_transactions` (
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
INSERT INTO `__new_ledger_transactions`("id", "restaurant_id", "order_id", "description", "created_by_id", "actor_type", "created_at") SELECT "id", "restaurant_id", "order_id", "description", "created_by_id", 'staff', "created_at" FROM `ledger_transactions`;--> statement-breakpoint
DROP TABLE `ledger_transactions`;--> statement-breakpoint
ALTER TABLE `__new_ledger_transactions` RENAME TO `ledger_transactions`;--> statement-breakpoint
CREATE INDEX `ledger_transactions_branch_idx` ON `ledger_transactions` (`restaurant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `ledger_transactions_order_unique` ON `ledger_transactions` (`order_id`) WHERE "ledger_transactions"."order_id" is not null;--> statement-breakpoint
CREATE TABLE `__new_order_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text,
	`restaurant_id` text NOT NULL,
	`cashier_id` text,
	`register_session_id` text,
	`payment_configuration_id` text,
	`method` text NOT NULL,
	`kind` text DEFAULT 'payment' NOT NULL,
	`amount` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cashier_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`register_session_id`) REFERENCES `pos_register_sessions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`payment_configuration_id`) REFERENCES `restaurant_payment_methods`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_order_payments`("id", "order_id", "restaurant_id", "cashier_id", "register_session_id", "payment_configuration_id", "method", "kind", "amount", "created_at") SELECT "id", "order_id", "restaurant_id", "cashier_id", "register_session_id", NULL, "method", "kind", "amount", "created_at" FROM `order_payments`;--> statement-breakpoint
DROP TABLE `order_payments`;--> statement-breakpoint
ALTER TABLE `__new_order_payments` RENAME TO `order_payments`;--> statement-breakpoint
CREATE INDEX `order_payments_order_idx` ON `order_payments` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_payments_branch_idx` ON `order_payments` (`restaurant_id`);--> statement-breakpoint
CREATE TABLE `__new_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`cashier_id` text,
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
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`floor_id`) REFERENCES `dining_floors`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`table_id`) REFERENCES `dining_tables`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`discount_id`) REFERENCES `discounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_orders`("id", "restaurant_id", "cashier_id", "register_session_id", "customer_id", "floor_id", "table_id", "order_date", "order_number", "order_ref", "alias", "source", "customer_phone", "delivery_address", "type", "workflow", "status", "kitchen_status", "payment_status", "payment_method", "requested_payment_provider", "notes", "kitchen_notes", "subtotal", "discount_id", "discount_code", "discount_amount", "tax_amount", "total", "refunded_amount", "inventory_committed", "scheduled_for", "sent_at", "paid_at", "completed_at", "created_at", "updated_at") SELECT "id", "restaurant_id", "cashier_id", "register_session_id", "customer_id", "floor_id", "table_id", "order_date", "order_number", "order_ref", "alias", "source", "customer_phone", "delivery_address", "type", "workflow", "status", "kitchen_status", "payment_status", "payment_method", NULL, "notes", "kitchen_notes", "subtotal", "discount_id", "discount_code", "discount_amount", "tax_amount", "total", "refunded_amount", "inventory_committed", NULL, "sent_at", "paid_at", "completed_at", "created_at", "updated_at" FROM `orders`;--> statement-breakpoint
DROP TABLE `orders`;--> statement-breakpoint
ALTER TABLE `__new_orders` RENAME TO `orders`;--> statement-breakpoint
CREATE UNIQUE INDEX `orders_branch_date_number_unique` ON `orders` (`restaurant_id`,`order_date`,`order_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `orders_branch_ref_unique` ON `orders` (`restaurant_id`,`order_ref`);--> statement-breakpoint
CREATE INDEX `orders_branch_status_idx` ON `orders` (`restaurant_id`,`status`);--> statement-breakpoint
CREATE INDEX `orders_cashier_idx` ON `orders` (`cashier_id`);--> statement-breakpoint
CREATE INDEX `orders_customer_idx` ON `orders` (`customer_id`);--> statement-breakpoint
CREATE TABLE `__new_customers` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`account_id` text,
	`name` text NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`phone_key` text,
	`notes` text DEFAULT '' NOT NULL,
	`order_count` integer DEFAULT 0 NOT NULL,
	`total_spent_in_cents` integer DEFAULT 0 NOT NULL,
	`credit_balance` integer DEFAULT 0 NOT NULL,
	`loyalty_points` integer DEFAULT 0 NOT NULL,
	`lifetime_loyalty_points` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `customer_accounts`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "customers_credit_balance_non_negative" CHECK("__new_customers"."credit_balance" >= 0),
	CONSTRAINT "customers_loyalty_points_non_negative" CHECK("__new_customers"."loyalty_points" >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_customers`("id", "restaurant_id", "account_id", "name", "email", "phone", "phone_key", "notes", "order_count", "total_spent_in_cents", "credit_balance", "loyalty_points", "lifetime_loyalty_points", "created_at") SELECT "id", "restaurant_id", NULL, "name", "email", "phone", "phone_key", "notes", "order_count", "total_spent_in_cents", "credit_balance", "loyalty_points", "lifetime_loyalty_points", "created_at" FROM `customers`;--> statement-breakpoint
DROP TABLE `customers`;--> statement-breakpoint
ALTER TABLE `__new_customers` RENAME TO `customers`;--> statement-breakpoint
CREATE INDEX `customers_restaurant_idx` ON `customers` (`restaurant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `customers_restaurant_phone_key_unique` ON `customers` (`restaurant_id`,`phone_key`) WHERE "customers"."phone_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `customers_restaurant_account_unique` ON `customers` (`restaurant_id`,`account_id`) WHERE "customers"."account_id" is not null;
--> statement-breakpoint
PRAGMA foreign_keys=ON;
