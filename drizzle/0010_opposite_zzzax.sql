ALTER TABLE `categories` ADD `image_blur_hash` text;--> statement-breakpoint
ALTER TABLE `categories` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `categories` SET `updated_at` = cast(unixepoch('subsecond') * 1000 as integer);--> statement-breakpoint
ALTER TABLE `items` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `items` SET `updated_at` = cast(unixepoch('subsecond') * 1000 as integer);
