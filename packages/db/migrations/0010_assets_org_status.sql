-- Cover per-organization status counts for GET /v1/assets?include=counts.
-- Group matching index entries without reading or sorting the asset rows.
SET @exists := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assets' AND INDEX_NAME = 'idx_assets_org_status'
);
-- >statement-breakpoint
SET @stmt := IF(@exists = 0,
  'ALTER TABLE `assets` ADD INDEX `idx_assets_org_status` (`org_id`, `status`)',
  'DO 0');
-- >statement-breakpoint
PREPARE add_index FROM @stmt;
-- >statement-breakpoint
EXECUTE add_index;
-- >statement-breakpoint
DEALLOCATE PREPARE add_index;
