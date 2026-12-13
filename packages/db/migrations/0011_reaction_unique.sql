-- One reaction per (video, viewer, emoji). Concurrent clicks from the same
-- viewer could insert the same reaction twice, inflating the counts; the
-- unique index makes the insert idempotent (INSERT IGNORE) and lets the API
-- toggle without a read-then-write race.
--
-- Duplicates are folded first, keeping the earliest row (smallest id within
-- equal timestamps). Safe to re-run: the cleanup finds nothing the second time
-- and the index is only added when missing.
DELETE newer FROM `reactions` AS newer
JOIN `reactions` AS older
  ON older.`playback_id` = newer.`playback_id`
 AND older.`session_id` = newer.`session_id`
 AND older.`emoji` = newer.`emoji`
 AND (older.`created_at` < newer.`created_at`
      OR (older.`created_at` = newer.`created_at` AND older.`id` < newer.`id`));
-- >statement-breakpoint
SET @reaction_unique := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reactions'
    AND INDEX_NAME = 'uq_reactions_playback_session_emoji'
);
-- >statement-breakpoint
SET @stmt := IF(@reaction_unique > 0,
  'DO 0',
  'ALTER TABLE `reactions` ADD UNIQUE INDEX `uq_reactions_playback_session_emoji` (`playback_id`, `session_id`, `emoji`)');
-- >statement-breakpoint
PREPARE add_reaction_unique FROM @stmt;
-- >statement-breakpoint
EXECUTE add_reaction_unique;
-- >statement-breakpoint
DEALLOCATE PREPARE add_reaction_unique;
