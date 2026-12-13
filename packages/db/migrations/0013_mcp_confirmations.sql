-- 0013_mcp_confirmations: single-use confirmations of high-impact assistant actions.
--
-- When an AI assistant redeems a confirmation (a confirmation token, or the
-- answer to a confirmation request shown by the client), its random nonce is
-- inserted here before the action runs. The primary key makes the first
-- redemption win across every API replica, and the record survives restarts,
-- so a confirmation never works twice. Rows are kept until the confirmation
-- expires (five minutes) and purged by the daily cleanup job.
--
-- Nonces are base64url, so the key compares bytes (case-sensitive).
-- Created only when missing, so a boot that stopped part-way completes it.

CREATE TABLE IF NOT EXISTS `mcp_confirmations` (
  `id` VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  `expires_at` TIMESTAMP NOT NULL,
  `used_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_mcp_confirmations_expires_at` (`expires_at`)
);
