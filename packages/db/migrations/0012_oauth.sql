-- 0012_oauth: OAuth 2.1 authorization server for AI assistants (MCP clients).
--
-- 1. `oauth_clients` — client applications: Client ID Metadata Documents
--    (`kind` = 'cimd', the client id is an https URL whose document is cached
--    here) and dynamic registrations (`kind` = 'dcr', `hvd_dcr_…` ids).
-- 2. `oauth_grants` — one connection per user and client: access level, the
--    active organization, and the user's `token_version` at consent (signing
--    out everywhere or changing the password ends the connection).
-- 3. `oauth_grant_orgs` — organizations a connection may act on, each tied to
--    the membership it was granted through (removing the member deletes it).
-- 4. `oauth_codes` — single-use authorization codes (hash only, 60 s).
-- 5. `oauth_tokens` — opaque access and refresh tokens (hash only); refresh
--    tokens rotate inside a family that is revoked as a whole on reuse.
-- 6. `mcp_activity` — what assistants changed, per connection (kept 30 days).
--
-- Every table is created only when missing, so a boot that stopped part-way
-- through this file completes it on the next start.

CREATE TABLE IF NOT EXISTS `oauth_clients` (
  `id` VARCHAR(36) PRIMARY KEY,
  `client_id` VARCHAR(2048) NOT NULL,
  `client_id_hash` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `name` VARCHAR(255) NULL,
  `redirect_uris` JSON NOT NULL,
  `metadata` JSON NULL,
  `fetched_at` TIMESTAMP NULL,
  `cache_until` TIMESTAMP NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_used_at` TIMESTAMP NULL,
  UNIQUE KEY `uq_oauth_clients_client_id_hash` (`client_id_hash`),
  INDEX `idx_oauth_clients_kind_created` (`kind`, `created_at`)
);
-- >statement-breakpoint
CREATE TABLE IF NOT EXISTS `oauth_grants` (
  `id` VARCHAR(36) PRIMARY KEY,
  `user_id` VARCHAR(36) NOT NULL,
  `client_pk` VARCHAR(36) NOT NULL,
  `access` VARCHAR(16) NOT NULL,
  `active_org_id` VARCHAR(36) NOT NULL,
  `token_version` INT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `first_used_at` TIMESTAMP NULL,
  `last_used_at` TIMESTAMP NULL,
  `revoked_at` TIMESTAMP NULL,
  UNIQUE KEY `uq_oauth_grants_user_client` (`user_id`, `client_pk`),
  INDEX `idx_oauth_grants_client` (`client_pk`),
  CONSTRAINT `fk_oauth_grants_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_oauth_grants_client` FOREIGN KEY (`client_pk`) REFERENCES `oauth_clients`(`id`) ON DELETE CASCADE
);
-- >statement-breakpoint
CREATE TABLE IF NOT EXISTS `oauth_grant_orgs` (
  `grant_id` VARCHAR(36) NOT NULL,
  `org_id` VARCHAR(36) NOT NULL,
  `member_id` VARCHAR(36) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`grant_id`, `org_id`),
  INDEX `idx_oauth_grant_orgs_org` (`org_id`),
  INDEX `idx_oauth_grant_orgs_member` (`member_id`),
  CONSTRAINT `fk_oauth_grant_orgs_grant` FOREIGN KEY (`grant_id`) REFERENCES `oauth_grants`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_oauth_grant_orgs_org` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_oauth_grant_orgs_member` FOREIGN KEY (`member_id`) REFERENCES `org_members`(`id`) ON DELETE CASCADE
);
-- >statement-breakpoint
CREATE TABLE IF NOT EXISTS `oauth_codes` (
  `code_hash` VARCHAR(64) PRIMARY KEY,
  `grant_id` VARCHAR(36) NOT NULL,
  `client_pk` VARCHAR(36) NOT NULL,
  `redirect_uri` VARCHAR(2048) NOT NULL,
  `code_challenge` VARCHAR(128) NOT NULL,
  `resource` VARCHAR(2048) NOT NULL,
  `scope` VARCHAR(255) NOT NULL,
  `family_id` VARCHAR(36) NULL,
  `expires_at` TIMESTAMP NOT NULL,
  `consumed_at` TIMESTAMP NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_oauth_codes_grant` (`grant_id`),
  INDEX `idx_oauth_codes_expires` (`expires_at`),
  CONSTRAINT `fk_oauth_codes_grant` FOREIGN KEY (`grant_id`) REFERENCES `oauth_grants`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_oauth_codes_client` FOREIGN KEY (`client_pk`) REFERENCES `oauth_clients`(`id`) ON DELETE CASCADE
);
-- >statement-breakpoint
CREATE TABLE IF NOT EXISTS `oauth_tokens` (
  `id` VARCHAR(36) PRIMARY KEY,
  `grant_id` VARCHAR(36) NOT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `token_hash` VARCHAR(64) NOT NULL,
  `family_id` VARCHAR(36) NOT NULL,
  `expires_at` TIMESTAMP NOT NULL,
  `rotated_at` TIMESTAMP NULL,
  `revoked_at` TIMESTAMP NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_oauth_tokens_hash` (`token_hash`),
  INDEX `idx_oauth_tokens_grant` (`grant_id`),
  INDEX `idx_oauth_tokens_family` (`family_id`),
  INDEX `idx_oauth_tokens_expires` (`expires_at`),
  CONSTRAINT `fk_oauth_tokens_grant` FOREIGN KEY (`grant_id`) REFERENCES `oauth_grants`(`id`) ON DELETE CASCADE
);
-- >statement-breakpoint
CREATE TABLE IF NOT EXISTS `mcp_activity` (
  `id` BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `grant_id` VARCHAR(36) NOT NULL,
  `org_id` VARCHAR(36) NOT NULL,
  `tool` VARCHAR(64) NOT NULL,
  `target_id` VARCHAR(64) NULL,
  `target_title` VARCHAR(255) NULL,
  `outcome` VARCHAR(16) NOT NULL,
  `error_code` VARCHAR(64) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_mcp_activity_grant` (`grant_id`, `id`),
  INDEX `idx_mcp_activity_org` (`org_id`, `id`),
  INDEX `idx_mcp_activity_created` (`created_at`),
  CONSTRAINT `fk_mcp_activity_grant` FOREIGN KEY (`grant_id`) REFERENCES `oauth_grants`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mcp_activity_org` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE
);
