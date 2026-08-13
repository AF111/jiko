-- Enforce a single cashier identity per terminal. Existing sessions are
-- revoked during this boundary migration so a stale cookie cannot win.
UPDATE `pos_cashier_sessions`
SET `revoked_at` = coalesce(`revoked_at`, cast(unixepoch('subsecond') * 1000 as integer));

CREATE UNIQUE INDEX IF NOT EXISTS `pos_cashier_sessions_terminal_active_unique`
ON `pos_cashier_sessions` (`terminal_id`)
WHERE `revoked_at` is null;
