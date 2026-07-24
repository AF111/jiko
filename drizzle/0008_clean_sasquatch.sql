ALTER TABLE `categories` ADD `code` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `categories` AS `category`
SET `code` = 'CAT' || (
	1000 + (
		SELECT COUNT(*)
		FROM `categories` AS `earlier`
		WHERE `earlier`.`restaurant_id` = `category`.`restaurant_id`
			AND `earlier`.`id` <= `category`.`id`
	)
);--> statement-breakpoint
CREATE UNIQUE INDEX `categories_restaurant_code_unique` ON `categories` (`restaurant_id`,`code`);
--> statement-breakpoint
UPDATE `items` AS `item`
SET `sku` = 'ITM' || (
	1000 + (
		SELECT COUNT(*)
		FROM `items` AS `earlier`
		WHERE `earlier`.`restaurant_id` = `item`.`restaurant_id`
			AND `earlier`.`id` <= `item`.`id`
	)
)
WHERE `sku` = '';--> statement-breakpoint
UPDATE `variants` AS `variant`
SET `sku` = 'VAR' || (
	1000 + (
		SELECT COUNT(*)
		FROM `variants` AS `earlier`
		WHERE `earlier`.`restaurant_id` = `variant`.`restaurant_id`
			AND `earlier`.`id` <= `variant`.`id`
	)
)
WHERE `sku` = '';
