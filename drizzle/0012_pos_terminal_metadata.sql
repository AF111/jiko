ALTER TABLE `pos_device_registrations` ADD `device_type` text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE `pos_device_registrations` ADD `platform` text DEFAULT 'Unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE `pos_device_registrations` ADD `platform_version` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `pos_device_registrations` ADD `browser` text DEFAULT 'Unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE `pos_device_registrations` ADD `browser_version` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `pos_device_registrations` ADD `model` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `pos_device_registrations` ADD `user_agent` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `pos_device_registrations` ADD `client_ip_hash` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `pos_device_registrations` ADD `client_metadata` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `pos_terminals` ADD `activation_code_ciphertext` text;--> statement-breakpoint
ALTER TABLE `pos_terminals` ADD `deleted_at` integer;