ALTER TABLE `businesses` ADD `slug` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `businesses` ADD `description` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `businesses` ADD `cover_url` text;--> statement-breakpoint
ALTER TABLE `businesses` ADD `website` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `businesses` SET `slug` = COALESCE((SELECT `slug` FROM `restaurants` WHERE `restaurants`.`business_id` = `businesses`.`id` AND `restaurants`.`is_primary` = 1 LIMIT 1), lower(replace(`name`, ' ', '-')) || '-' || lower(substr(`id`, -6))) WHERE `slug` = '';--> statement-breakpoint
CREATE UNIQUE INDEX `businesses_slug_unique` ON `businesses` (`slug`);--> statement-breakpoint
ALTER TABLE `categories` ADD `slug` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `categories` SET `slug` = lower(replace(`name`, ' ', '-')) || '-' || lower(substr(`id`, -6)) WHERE `slug` = '';--> statement-breakpoint
CREATE UNIQUE INDEX `categories_restaurant_slug_unique` ON `categories` (`restaurant_id`,`slug`);--> statement-breakpoint
ALTER TABLE `items` ADD `slug` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `items` SET `slug` = lower(replace(`name`, ' ', '-')) || '-' || lower(substr(`id`, -6)) WHERE `slug` = '';--> statement-breakpoint
CREATE UNIQUE INDEX `items_restaurant_slug_unique` ON `items` (`restaurant_id`,`slug`);--> statement-breakpoint
ALTER TABLE `restaurants` DROP COLUMN `logo_url`;--> statement-breakpoint
ALTER TABLE `restaurants` DROP COLUMN `cover_url`;
