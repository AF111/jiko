DROP INDEX `restaurants_slug_unique`;--> statement-breakpoint
CREATE UNIQUE INDEX `branches_restaurant_slug_unique` ON `restaurants` (`business_id`,`slug`);