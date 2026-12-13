-- Interface language saved on the account, so the dashboard opens in the
-- user's language on every device. One of APP_LOCALES (validated by the API);
-- NULL until the user picks one, in which case the browser's language applies.
--
-- Safe to re-run: if a boot stopped after the ALTER but before this file was
-- recorded, the next boot finds the column and keeps it (and its values). Only
-- a column of exactly this shape is kept; any other `locale` column makes the
-- ALTER fail loudly instead of being silently reused.
SET @locale_column := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'locale'
    AND DATA_TYPE = 'varchar' AND CHARACTER_MAXIMUM_LENGTH = 16 AND IS_NULLABLE = 'YES'
);
-- >statement-breakpoint
SET @stmt := IF(@locale_column = 1,
  'DO 0',
  'ALTER TABLE `users` ADD COLUMN `locale` VARCHAR(16) NULL AFTER `name`');
-- >statement-breakpoint
PREPARE add_locale FROM @stmt;
-- >statement-breakpoint
EXECUTE add_locale;
-- >statement-breakpoint
DEALLOCATE PREPARE add_locale;
