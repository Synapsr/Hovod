-- Interface language saved on the account, so the dashboard opens in the
-- user's language on every device. One of APP_LOCALES (validated by the API);
-- NULL until the user picks one, in which case the browser's language applies.
ALTER TABLE `users`
  ADD COLUMN `locale` VARCHAR(16) NULL AFTER `name`;
