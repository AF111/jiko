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
INSERT INTO `restaurant_payment_accounts` (
	`id`,
	`payment_method_id`,
	`restaurant_id`,
	`label`,
	`configuration`,
	`enabled`,
	`sort_order`,
	`created_at`,
	`updated_at`
)
SELECT
	`id` || ':legacy-account',
	`id`,
	`restaurant_id`,
	CASE `provider`
		WHEN 'evc_plus' THEN 'EVC Plus'
		WHEN 'edahab' THEN 'eDahab'
		ELSE `provider`
	END || ' ' ||
	CASE json_extract(`configuration`, '$.account.type')
		WHEN 'merchant' THEN 'merchant'
		ELSE 'personal'
	END,
	json_object(
		'type',
		CASE json_extract(`configuration`, '$.account.type')
			WHEN 'merchant' THEN 'merchant'
			ELSE 'personal'
		END,
		'identifier',
		CASE json_extract(`configuration`, '$.account.type')
			WHEN 'merchant' THEN COALESCE(
				json_extract(`configuration`, '$.account.merchantCode'),
				json_extract(`configuration`, '$.account.identifier')
			)
			ELSE COALESCE(
				json_extract(`configuration`, '$.account.phoneNumber'),
				json_extract(`configuration`, '$.account.identifier')
			)
		END
	),
	true,
	0,
	`created_at`,
	`updated_at`
FROM `restaurant_payment_methods`
WHERE
	json_valid(`configuration`) = 1
	AND json_type(`configuration`, '$.account') = 'object'
	AND trim(
		COALESCE(
			CASE json_extract(`configuration`, '$.account.type')
				WHEN 'merchant' THEN COALESCE(
					json_extract(`configuration`, '$.account.merchantCode'),
					json_extract(`configuration`, '$.account.identifier')
				)
				ELSE COALESCE(
					json_extract(`configuration`, '$.account.phoneNumber'),
					json_extract(`configuration`, '$.account.identifier')
				)
			END,
			''
		)
	) <> '';--> statement-breakpoint
UPDATE `restaurant_payment_methods`
SET `configuration` = json_remove(`configuration`, '$.account')
WHERE
	json_valid(`configuration`) = 1
	AND json_type(`configuration`, '$.account') = 'object';--> statement-breakpoint
ALTER TABLE `order_payments` ADD `payment_account_id` text REFERENCES restaurant_payment_accounts(id);--> statement-breakpoint
ALTER TABLE `order_payments` ADD `payment_account_snapshot` text;--> statement-breakpoint
ALTER TABLE `payment_intents` ADD `payment_account_id` text REFERENCES restaurant_payment_accounts(id);--> statement-breakpoint
ALTER TABLE `payment_intents` ADD `payment_account_snapshot` text;--> statement-breakpoint
UPDATE `order_payments`
SET `payment_configuration_id` = (
	SELECT `method`.`id`
	FROM `restaurant_payment_methods` AS `method`
	INNER JOIN `restaurants` AS `branch`
		ON `branch`.`id` = `order_payments`.`restaurant_id`
	WHERE
		`method`.`provider` = `order_payments`.`method`
		AND `method`.`restaurant_id` IN (
			`branch`.`id`,
			COALESCE(`branch`.`parent_restaurant_id`, `branch`.`id`)
		)
	ORDER BY
		CASE WHEN `method`.`restaurant_id` = `branch`.`id` THEN 0 ELSE 1 END,
		`method`.`sort_order`
	LIMIT 1
)
WHERE `payment_configuration_id` IS NULL;--> statement-breakpoint
UPDATE `order_payments`
SET `payment_account_id` = (
	SELECT `account`.`id`
	FROM `restaurant_payment_accounts` AS `account`
	WHERE `account`.`payment_method_id` = `order_payments`.`payment_configuration_id`
	ORDER BY `account`.`sort_order`, `account`.`id`
	LIMIT 1
)
WHERE `method` IN ('evc_plus', 'edahab');--> statement-breakpoint
UPDATE `order_payments`
SET `payment_account_snapshot` = (
	SELECT json_object(
		'provider', `method`.`provider`,
		'providerLabel',
		CASE `method`.`provider`
			WHEN 'evc_plus' THEN 'EVC Plus'
			WHEN 'edahab' THEN 'eDahab'
			ELSE `method`.`provider`
		END,
		'accountLabel', `account`.`label`,
		'accountType', json_extract(`account`.`configuration`, '$.type'),
		'accountIdentifier', json_extract(`account`.`configuration`, '$.identifier')
	)
	FROM `restaurant_payment_accounts` AS `account`
	INNER JOIN `restaurant_payment_methods` AS `method`
		ON `method`.`id` = `account`.`payment_method_id`
	WHERE `account`.`id` = `order_payments`.`payment_account_id`
)
WHERE `payment_account_id` IS NOT NULL;--> statement-breakpoint
UPDATE `payment_intents`
SET `payment_account_id` = (
	SELECT `account`.`id`
	FROM `restaurant_payment_accounts` AS `account`
	WHERE `account`.`payment_method_id` = `payment_intents`.`payment_configuration_id`
	ORDER BY `account`.`sort_order`, `account`.`id`
	LIMIT 1
)
WHERE `provider` IN ('evc_plus', 'edahab');--> statement-breakpoint
UPDATE `payment_intents`
SET `payment_account_snapshot` = (
	SELECT json_object(
		'provider', `method`.`provider`,
		'providerLabel',
		CASE `method`.`provider`
			WHEN 'evc_plus' THEN 'EVC Plus'
			WHEN 'edahab' THEN 'eDahab'
			ELSE `method`.`provider`
		END,
		'accountLabel', `account`.`label`,
		'accountType', json_extract(`account`.`configuration`, '$.type'),
		'accountIdentifier', json_extract(`account`.`configuration`, '$.identifier')
	)
	FROM `restaurant_payment_accounts` AS `account`
	INNER JOIN `restaurant_payment_methods` AS `method`
		ON `method`.`id` = `account`.`payment_method_id`
	WHERE `account`.`id` = `payment_intents`.`payment_account_id`
)
WHERE `payment_account_id` IS NOT NULL;--> statement-breakpoint
INSERT INTO `pos_register_reconciliations` (
	`id`,
	`session_id`,
	`provider`,
	`reconciliation_key`,
	`label`,
	`opening_amount`,
	`incoming`,
	`outgoing`,
	`expected`,
	`actual`,
	`variance`
)
SELECT
	`id` || ':legacy:cash',
	`id`,
	'cash',
	'cash',
	'Cash',
	`opening_float`,
	COALESCE(`cash_in`, 0),
	COALESCE(`cash_out`, 0),
	COALESCE(`expected_cash`, `opening_float`),
	`actual_cash`,
	`variance`
FROM `pos_register_sessions`
WHERE
	`cash_in` IS NOT NULL
	OR `cash_out` IS NOT NULL
	OR `expected_cash` IS NOT NULL
	OR `actual_cash` IS NOT NULL
	OR `variance` IS NOT NULL;--> statement-breakpoint
INSERT INTO `pos_register_reconciliations` (
	`id`,
	`session_id`,
	`payment_configuration_id`,
	`payment_account_id`,
	`provider`,
	`reconciliation_key`,
	`label`,
	`account_snapshot`,
	`opening_amount`,
	`incoming`,
	`outgoing`,
	`expected`,
	`actual`,
	`variance`
)
SELECT
	`session`.`id` || ':legacy:evc_plus',
	`session`.`id`,
	`method`.`id`,
	`account`.`id`,
	'evc_plus',
	CASE
		WHEN `account`.`id` IS NULL THEN 'evc_plus'
		ELSE 'evc_plus:' || `account`.`id`
	END,
	CASE
		WHEN `account`.`id` IS NULL THEN 'EVC Plus'
		ELSE 'EVC Plus · ' || `account`.`label`
	END,
	CASE
		WHEN `account`.`id` IS NULL THEN NULL
		ELSE json_object(
			'provider', 'evc_plus',
			'providerLabel', 'EVC Plus',
			'accountLabel', `account`.`label`,
			'accountType', json_extract(`account`.`configuration`, '$.type'),
			'accountIdentifier', json_extract(`account`.`configuration`, '$.identifier')
		)
	END,
	0,
	COALESCE(`session`.`evc_plus_in`, 0),
	COALESCE(`session`.`evc_plus_out`, 0),
	COALESCE(`session`.`expected_evc_plus`, 0),
	`session`.`actual_evc_plus`,
	`session`.`evc_plus_variance`
FROM `pos_register_sessions` AS `session`
LEFT JOIN `restaurant_payment_methods` AS `method`
	ON `method`.`id` = (
		SELECT `candidate`.`id`
		FROM `restaurant_payment_methods` AS `candidate`
		INNER JOIN `restaurants` AS `branch`
			ON `branch`.`id` = `session`.`restaurant_id`
		WHERE
			`candidate`.`provider` = 'evc_plus'
			AND `candidate`.`restaurant_id` IN (
				`branch`.`id`,
				COALESCE(`branch`.`parent_restaurant_id`, `branch`.`id`)
			)
		ORDER BY
			CASE WHEN `candidate`.`restaurant_id` = `branch`.`id` THEN 0 ELSE 1 END,
			`candidate`.`sort_order`
		LIMIT 1
	)
LEFT JOIN `restaurant_payment_accounts` AS `account`
	ON `account`.`id` = (
		SELECT `candidate_account`.`id`
		FROM `restaurant_payment_accounts` AS `candidate_account`
		WHERE `candidate_account`.`payment_method_id` = `method`.`id`
		ORDER BY `candidate_account`.`sort_order`, `candidate_account`.`id`
		LIMIT 1
	)
WHERE
	`session`.`evc_plus_in` IS NOT NULL
	OR `session`.`evc_plus_out` IS NOT NULL
	OR `session`.`expected_evc_plus` IS NOT NULL
	OR `session`.`actual_evc_plus` IS NOT NULL
	OR `session`.`evc_plus_variance` IS NOT NULL;--> statement-breakpoint
INSERT INTO `pos_register_reconciliations` (
	`id`,
	`session_id`,
	`payment_configuration_id`,
	`payment_account_id`,
	`provider`,
	`reconciliation_key`,
	`label`,
	`account_snapshot`,
	`opening_amount`,
	`incoming`,
	`outgoing`,
	`expected`,
	`actual`,
	`variance`
)
SELECT
	`session`.`id` || ':legacy:edahab',
	`session`.`id`,
	`method`.`id`,
	`account`.`id`,
	'edahab',
	CASE
		WHEN `account`.`id` IS NULL THEN 'edahab'
		ELSE 'edahab:' || `account`.`id`
	END,
	CASE
		WHEN `account`.`id` IS NULL THEN 'eDahab'
		ELSE 'eDahab · ' || `account`.`label`
	END,
	CASE
		WHEN `account`.`id` IS NULL THEN NULL
		ELSE json_object(
			'provider', 'edahab',
			'providerLabel', 'eDahab',
			'accountLabel', `account`.`label`,
			'accountType', json_extract(`account`.`configuration`, '$.type'),
			'accountIdentifier', json_extract(`account`.`configuration`, '$.identifier')
		)
	END,
	0,
	COALESCE(`session`.`edahab_in`, 0),
	COALESCE(`session`.`edahab_out`, 0),
	COALESCE(`session`.`expected_edahab`, 0),
	`session`.`actual_edahab`,
	`session`.`edahab_variance`
FROM `pos_register_sessions` AS `session`
LEFT JOIN `restaurant_payment_methods` AS `method`
	ON `method`.`id` = (
		SELECT `candidate`.`id`
		FROM `restaurant_payment_methods` AS `candidate`
		INNER JOIN `restaurants` AS `branch`
			ON `branch`.`id` = `session`.`restaurant_id`
		WHERE
			`candidate`.`provider` = 'edahab'
			AND `candidate`.`restaurant_id` IN (
				`branch`.`id`,
				COALESCE(`branch`.`parent_restaurant_id`, `branch`.`id`)
			)
		ORDER BY
			CASE WHEN `candidate`.`restaurant_id` = `branch`.`id` THEN 0 ELSE 1 END,
			`candidate`.`sort_order`
		LIMIT 1
	)
LEFT JOIN `restaurant_payment_accounts` AS `account`
	ON `account`.`id` = (
		SELECT `candidate_account`.`id`
		FROM `restaurant_payment_accounts` AS `candidate_account`
		WHERE `candidate_account`.`payment_method_id` = `method`.`id`
		ORDER BY `candidate_account`.`sort_order`, `candidate_account`.`id`
		LIMIT 1
	)
WHERE
	`session`.`edahab_in` IS NOT NULL
	OR `session`.`edahab_out` IS NOT NULL
	OR `session`.`expected_edahab` IS NOT NULL
	OR `session`.`actual_edahab` IS NOT NULL
	OR `session`.`edahab_variance` IS NOT NULL;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `cash_in`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `cash_out`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `expected_cash`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `actual_cash`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `variance`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `evc_plus_in`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `evc_plus_out`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `expected_evc_plus`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `actual_evc_plus`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `evc_plus_variance`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `edahab_in`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `edahab_out`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `expected_edahab`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `actual_edahab`;--> statement-breakpoint
ALTER TABLE `pos_register_sessions` DROP COLUMN `edahab_variance`;
