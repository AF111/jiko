-- Terminal activation codes are now issued only by authenticated restaurant
-- administrators. Anonymous terminals redeem an organization code plus the
-- one-time code and never generate or retrieve activation secrets.
DROP TABLE IF EXISTS `pos_terminal_activation_requests`;

CREATE TABLE `pos_terminal_activation_attempts` (
	`attempt_key` text PRIMARY KEY NOT NULL,
	`failure_count` integer DEFAULT 0 NOT NULL,
	`window_started_at` integer NOT NULL,
	`last_failed_at` integer NOT NULL,
	`blocked_until` integer
);
CREATE INDEX `pos_terminal_activation_attempts_blocked_idx` ON `pos_terminal_activation_attempts` (`blocked_until`);
