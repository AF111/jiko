ALTER TABLE `order_lines` ADD `inventory_tracked` integer DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE `order_lines`
SET `inventory_tracked` = true
WHERE EXISTS (
	SELECT 1
	FROM `orders`
	INNER JOIN `item_branches`
		ON `item_branches`.`restaurant_id` = `orders`.`restaurant_id`
		AND `item_branches`.`item_id` = `order_lines`.`item_id`
	WHERE `orders`.`id` = `order_lines`.`order_id`
		AND `orders`.`inventory_committed` = true
		AND `item_branches`.`track_inventory` = true
);
