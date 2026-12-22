-- 0014_encoding: several codecs per quality, and the real progress of a job.
--
-- 1. `renditions` gains `encoder` (what produced it: libx264, libsvtav1,
--    h264_nvenc…; NULL for earlier videos).
-- 2. `jobs` gains `progress` (percent of the running job; NULL when unknown).
-- 3. One row per quality AND codec: a video may have the same quality in H.264
--    and in AV1. The new unique index is added before the old one goes, so the
--    foreign key on `asset_id` always has an index to use.
--
-- Every step checks what is already there, so a boot that stopped part-way
-- completes it.
SET @has_encoder := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'renditions' AND COLUMN_NAME = 'encoder'
);
-- >statement-breakpoint
SET @stmt := IF(@has_encoder > 0, 'DO 0',
  'ALTER TABLE `renditions` ADD COLUMN `encoder` VARCHAR(32) NULL AFTER `codec`');
-- >statement-breakpoint
PREPARE add_rendition_encoder FROM @stmt;
-- >statement-breakpoint
EXECUTE add_rendition_encoder;
-- >statement-breakpoint
DEALLOCATE PREPARE add_rendition_encoder;
-- >statement-breakpoint
SET @has_progress := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs' AND COLUMN_NAME = 'progress'
);
-- >statement-breakpoint
SET @stmt := IF(@has_progress > 0, 'DO 0',
  'ALTER TABLE `jobs` ADD COLUMN `progress` TINYINT UNSIGNED NULL AFTER `current_step`');
-- >statement-breakpoint
PREPARE add_job_progress FROM @stmt;
-- >statement-breakpoint
EXECUTE add_job_progress;
-- >statement-breakpoint
DEALLOCATE PREPARE add_job_progress;
-- >statement-breakpoint
SET @has_codec_unique := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'renditions'
    AND INDEX_NAME = 'uq_renditions_asset_quality_codec'
);
-- >statement-breakpoint
SET @stmt := IF(@has_codec_unique > 0, 'DO 0',
  'ALTER TABLE `renditions` ADD UNIQUE INDEX `uq_renditions_asset_quality_codec` (`asset_id`, `quality`, `codec`)');
-- >statement-breakpoint
PREPARE add_codec_unique FROM @stmt;
-- >statement-breakpoint
EXECUTE add_codec_unique;
-- >statement-breakpoint
DEALLOCATE PREPARE add_codec_unique;
-- >statement-breakpoint
SET @has_quality_unique := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'renditions'
    AND INDEX_NAME = 'uq_renditions_asset_quality'
);
-- >statement-breakpoint
SET @stmt := IF(@has_quality_unique = 0, 'DO 0',
  'ALTER TABLE `renditions` DROP INDEX `uq_renditions_asset_quality`');
-- >statement-breakpoint
PREPARE drop_quality_unique FROM @stmt;
-- >statement-breakpoint
EXECUTE drop_quality_unique;
-- >statement-breakpoint
DEALLOCATE PREPARE drop_quality_unique;
