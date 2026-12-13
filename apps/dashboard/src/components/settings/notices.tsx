import { useT } from '../../lib/i18n/index.js';
import { reloadPage } from '../../lib/leave-guard.js';
import { Button, EmptyState, IconCircleAlert, IconInfo, IconTriangleAlert } from '../ui/index.js';

/** Members see the organization's settings without being able to change them. */
export function ReadOnlyNotice() {
  const { t } = useT();
  return (
    <p className="flex items-start gap-2.5 rounded-lg border border-info-border bg-info-subtle px-3.5 py-3 text-sm text-fg">
      <IconInfo size={16} className="mt-0.5 shrink-0 text-info" />
      <span>{t.settings.membersReadOnly}</span>
    </p>
  );
}

/** A later read failed: the last loaded values stay on screen and stay editable. */
export function RefreshFailed({ onRetry, retrying, message }: { onRetry: () => void; retrying: boolean; message?: string }) {
  const { t } = useT();
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-border bg-warning-subtle px-3.5 py-2.5 text-sm text-fg">
      <span className="flex min-w-0 items-start gap-2.5">
        <IconTriangleAlert size={16} className="mt-0.5 shrink-0 text-warning" />
        <span>{message ?? t.settings.refreshFailed}</span>
      </span>
      <Button size="sm" onClick={onRetry} loading={retrying}>{t.common.retry}</Button>
    </div>
  );
}

/** The first read failed: nothing to show or edit until it succeeds. */
export function LoadFailed({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  const { t } = useT();
  return (
    <div className="py-12">
      <EmptyState
        icon={<IconCircleAlert size={28} className="text-danger" />}
        title={t.settings.failedLoadSettings}
        action={<Button onClick={onRetry} loading={retrying}>{t.common.retry}</Button>}
      />
    </div>
  );
}

/** Another tab switched the organization or the account: this page can no longer save. */
export function SessionChangedBanner() {
  const { t } = useT();
  return (
    <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-border bg-warning-subtle px-3.5 py-3 text-sm text-fg">
      <span className="flex min-w-0 items-start gap-2.5">
        <IconTriangleAlert size={16} className="mt-0.5 shrink-0 text-warning" />
        <span>
          <strong className="font-semibold">{t.settings.sessionChangedTitle}.</strong> {t.settings.sessionChanged}
        </span>
      </span>
      <Button size="sm" variant="primary" onClick={reloadPage}>{t.settings.reload}</Button>
    </div>
  );
}
