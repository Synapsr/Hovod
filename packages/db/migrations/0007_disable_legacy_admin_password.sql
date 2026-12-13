-- Older boots printed this account's generated password. Require a CLI reset
-- and invalidate existing sessions before accepting the address at login.
UPDATE users
SET password_hash = '!', token_version = token_version + 1
WHERE email = 'admin@localhost' AND password_hash <> '!';
