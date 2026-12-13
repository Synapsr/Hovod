-- 0009_billing_guards: bookkeeping that makes the cloud limits hold under
-- concurrency and across Stripe's 24 h Checkout window.
--
-- 1. `trial_claims` — one free trial per owner, ever. The row is reserved when a
--    Checkout with a trial is opened (PRIMARY KEY on the owner, with the
--    session's id and expiry), released only after Stripe confirms that session
--    expired, and marked consumed as soon as a trialing subscription is mirrored.
--    No foreign key: the marker outlives the organization and the Stripe
--    customer it was claimed for.
-- 2. `checkout_reservations` — the last Checkout session an organization
--    authorized (one row per org): `open` while its URL may be paid,
--    `completing` once Stripe reports it complete with `subscription_id`, and
--    `mirrored` once that subscription is tracked. Only this session may replace
--    a live subscription; a new one is issued only after Stripe confirms the
--    previous one expired, so an org cannot complete two subscriptions.
-- 3. `usage_reservations` — encoding / transcription seconds admitted by the
--    worker but not yet recorded in `usage_monthly`. Reserved under a lock on the
--    organization row, settled once on success, released on failure; expired
--    rows are swept by a periodic job, never during an admission.

CREATE TABLE `trial_claims` (
  `owner_id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `org_id` VARCHAR(36) NOT NULL,
  `checkout_session_id` VARCHAR(255) NULL,
  `expires_at` TIMESTAMP NULL,
  `consumed_at` TIMESTAMP NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_trial_claims_org_id` (`org_id`)
);
-- >statement-breakpoint
CREATE TABLE `checkout_reservations` (
  `org_id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `session_id` VARCHAR(255) NOT NULL,
  `plan` VARCHAR(32) NOT NULL,
  `trial` TINYINT(1) NOT NULL DEFAULT 0,
  `status` VARCHAR(16) NOT NULL DEFAULT 'open',
  `subscription_id` VARCHAR(255) NULL,
  `expires_at` TIMESTAMP NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_checkout_reservations_org` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE
);
-- >statement-breakpoint
CREATE TABLE `usage_reservations` (
  `id` VARCHAR(64) NOT NULL PRIMARY KEY,
  `org_id` VARCHAR(36) NOT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `month` CHAR(7) NOT NULL,
  `seconds` BIGINT NOT NULL,
  `expires_at` TIMESTAMP NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_usage_reservations_org_kind` (`org_id`, `kind`),
  CONSTRAINT `fk_usage_reservations_org` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE
);
