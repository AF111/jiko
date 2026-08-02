ALTER TABLE `orders` ADD `terminal_id` text REFERENCES pos_terminals(id) ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX `orders_terminal_idx` ON `orders` (`terminal_id`);
