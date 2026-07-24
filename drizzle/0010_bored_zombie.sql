PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_restaurants` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`parent_restaurant_id` text,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`logo_url` text,
	`cover_url` text,
	`address` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`website` text DEFAULT '' NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`is_primary` integer DEFAULT false NOT NULL,
	`track_inventory` integer DEFAULT false NOT NULL,
	`is_published` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_restaurants`(
	"id", "owner_id", "parent_restaurant_id", "name", "slug", "description",
	"logo_url", "cover_url", "address", "phone", "email", "website", "currency",
	"is_primary", "track_inventory", "is_published", "created_at", "updated_at"
)
SELECT
	r."id",
	r."owner_id",
	CASE WHEN r."is_primary" = 1 THEN NULL ELSE (
		SELECT primary_branch."id"
		FROM "restaurants" primary_branch
		WHERE primary_branch."business_id" = r."business_id"
			AND primary_branch."is_primary" = 1
		LIMIT 1
	) END,
	CASE WHEN r."is_primary" = 1 THEN COALESCE(b."name", r."name") ELSE r."name" END,
	CASE WHEN r."is_primary" = 1 THEN COALESCE(NULLIF(b."slug", ''), r."slug") ELSE r."slug" END,
	CASE WHEN r."is_primary" = 1 THEN COALESCE(b."description", r."description") ELSE r."description" END,
	CASE WHEN r."is_primary" = 1 THEN b."logo_url" ELSE NULL END,
	CASE WHEN r."is_primary" = 1 THEN b."cover_url" ELSE NULL END,
	r."address",
	r."phone",
	r."email",
	CASE WHEN r."is_primary" = 1 THEN COALESCE(b."website", r."website") ELSE r."website" END,
	CASE WHEN r."is_primary" = 1 THEN COALESCE(b."default_currency", r."currency") ELSE r."currency" END,
	r."is_primary",
	CASE WHEN r."is_primary" = 1 THEN COALESCE(b."track_inventory_by_default", r."track_inventory") ELSE r."track_inventory" END,
	r."is_published",
	r."created_at",
	r."updated_at"
FROM "restaurants" r
LEFT JOIN "businesses" b ON b."id" = r."business_id";--> statement-breakpoint
DROP TABLE `restaurants`;--> statement-breakpoint
ALTER TABLE `__new_restaurants` RENAME TO `restaurants`;--> statement-breakpoint
DROP TABLE `businesses`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `restaurants_parent_slug_unique` ON `restaurants` (`parent_restaurant_id`,`slug`);--> statement-breakpoint
CREATE INDEX `restaurants_owner_idx` ON `restaurants` (`owner_id`);--> statement-breakpoint
CREATE INDEX `restaurants_parent_idx` ON `restaurants` (`parent_restaurant_id`);--> statement-breakpoint
ALTER TABLE `items` DROP COLUMN `sku`;--> statement-breakpoint
ALTER TABLE `variants` DROP COLUMN `sku`;
