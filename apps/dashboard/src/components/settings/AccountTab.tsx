import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, ApiError, INVALID_PASSWORD_CODE, SESSION_CHANGED_CODE } from '../../lib/api.js';
import { useLanguageChoice } from '../../lib/account-locale.js';
import { setToken } from '../../lib/auth.js';
import { LOCALE_INFO, useT } from '../../lib/i18n/index.js';
import type { MeData } from '../../lib/types.js';
import { LanguageDialog } from '../LanguagePicker.js';
import { ME_QUERY_KEY, useMe } from '../SubscriptionGate.js';
import { Avatar, Button, buttonClasses, ConfirmDialog, EmptyState, IconCircleAlert, IconLanguages, IconLogOut, Input, Skeleton, useToast } from '../ui/index.js';
import { RefreshFailed } from './notices.js';
import { SettingsCard } from './SettingsCard.js';
import { PASSWORD_MAX, PASSWORD_MIN, passwordProblems } from './rules.js';
import { useSettingsSession, writeErrorMessage } from './session.js';
import { SaveBar } from './unsaved.js';

const NAME_MAX = 255;

/** Profile (display name, language), password and sessions of the signed-in user. */
export function AccountTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useT();
  const { data: me, isPending, isError, isFetching, refetch } = useMe();

  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  if (isPending) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-64 rounded-lg" />
        <Skeleton className="h-72 rounded-lg" />
        <Skeleton className="h-32 rounded-lg" />
      </div>
    );
  }

  // The full error screen only when there is nothing to show: a failed refresh keeps the form (and its draft) mounted.
  if (!me) {
    return (
      <div className="py-12">
        <EmptyState
          icon={<IconCircleAlert size={28} className="text-danger" />}
          title={t.settings.failedLoadSettings}
          action={<Button onClick={() => refetch()} loading={isFetching}>{t.common.retry}</Button>}
        />
      </div>
    );
  }

  return (
    <>
      {isError && (
        <div className="mb-6">
          <RefreshFailed onRetry={() => { void refetch(); }} retrying={isFetching} />
        </div>
      )}
      <AccountContent me={me} onDirtyChange={onDirtyChange} />
    </>
  );
}

function AccountContent({ me, onDirtyChange }: { me: MeData; onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useT();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { identity, changed: sessionChanged } = useSettingsSession();
  const [draft, setDraft] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [passwordDirty, setPasswordDirty] = useState(false);

  const saved = me.user.name ?? '';
  const name = draft ?? saved;
  const nameDirty = draft !== null && name.trim() !== saved;
  const nameError = nameDirty && name.trim() === '' ? t.settings.nameRequired : '';

  // Typed passwords count as unsaved too (leaving asks), but they have their own button.
  const dirty = nameDirty || passwordDirty;
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const revert = () => {
    setDraft(null);
    setTouched(false);
  };

  const save = async () => {
    if (!nameDirty || nameError) return;
    const submitted = draft;
    setSaving(true);
    try {
      const res = await api<{ user: { id: string; name: string | null } }>('/v1/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() }),
        session: identity,
      });
      // The account menu reads the same cache entry.
      queryClient.setQueryData<MeData>(ME_QUERY_KEY, (prev) => (
        prev && prev.user.id === res.user.id ? { ...prev, user: { ...prev.user, name: res.user.name ?? '' } } : prev));
      // A name typed while the request ran stays as an unsaved change.
      setDraft((d) => (d === submitted ? null : d));
      setTouched(false);
      toast({ tone: 'success', title: t.settings.profileSaved });
    } catch (err) {
      toast({ tone: 'danger', title: t.settings.failedSaveProfile, description: writeErrorMessage(err, t) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="space-y-6">
        <ProfileCard
          me={me}
          name={name}
          nameError={touched ? nameError : ''}
          onNameChange={setDraft}
          onNameBlur={() => setTouched(true)}
        />
        <PasswordCard onDirtyChange={setPasswordDirty} />
        <SessionsCard />
      </div>
      <SaveBar dirty={nameDirty} saving={saving} canSave={!nameError && !sessionChanged} onSave={save} onRevert={revert} />
    </>
  );
}

/* ─── Profile: display name (save bar) and language (applies at once) ── */

function ProfileCard({
  me,
  name,
  nameError,
  onNameChange,
  onNameBlur,
}: {
  me: MeData;
  name: string;
  nameError: string;
  onNameChange: (name: string) => void;
  onNameBlur: () => void;
}) {
  const { t, locale } = useT();
  const queryClient = useQueryClient();
  const chooseLanguage = useLanguageChoice();
  const [languageOpen, setLanguageOpen] = useState(false);
  const shownName = name.trim() || me.user.email;

  return (
    <>
      <SettingsCard title={t.settings.profileTitle} description={t.settings.profileDesc}>
        <div className="flex flex-col gap-5">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={shownName} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-fg">{shownName}</p>
              <p className="truncate text-xs text-fg-subtle">{me.user.email}</p>
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <Input
              label={t.settings.displayName}
              value={name}
              maxLength={NAME_MAX}
              autoComplete="name"
              hint={t.settings.displayNameHint}
              error={nameError}
              onChange={(e) => onNameChange(e.target.value)}
              onBlur={onNameBlur}
            />
            <Input label={t.settings.email} value={me.user.email} readOnly type="email" hint={t.settings.emailHint} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-fg">{t.settings.languageTitle}</p>
              <p className="mt-0.5 text-xs text-fg-subtle">{t.settings.languageDesc}</p>
            </div>
            <Button icon={<IconLanguages size={16} />} onClick={() => setLanguageOpen(true)} aria-haspopup="dialog">
              <span lang={locale}>{LOCALE_INFO[locale].native}</span>
              <span className="sr-only">{` — ${t.settings.changeLanguage}`}</span>
            </Button>
          </div>
        </div>
      </SettingsCard>

      {languageOpen && (
        <LanguageDialog
          onClose={() => setLanguageOpen(false)}
          onChange={(next) => {
            // Shown at once and saved on the account; writes are queued, the last choice wins.
            void chooseLanguage(next, {
              userId: me.user.id,
              saved: me.user.locale ?? null,
              onSaved: (userId, savedLocale) => {
                queryClient.setQueryData<MeData>(ME_QUERY_KEY, (prev) => (
                  prev && prev.user.id === userId ? { ...prev, user: { ...prev.user, locale: savedLocale } } : prev));
              },
            });
          }}
        />
      )}
    </>
  );
}

/* ─── Password ─────────────────────────────────────────────── */

function PasswordCard({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useT();
  const { toast } = useToast();
  const { identity } = useSettingsSession();
  const formId = useId();
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [currentError, setCurrentError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const dirty = current !== '' || next !== '' || confirm !== '';
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const problems = passwordProblems(next, confirm);
  const nextError = submitted && problems.next
    ? (problems.next === 'short' ? t.settings.passwordTooShort : t.settings.passwordTooLong).replace('{count}', String(problems.next === 'short' ? PASSWORD_MIN : PASSWORD_MAX))
    : '';
  const confirmError = submitted && !problems.next && problems.confirm ? t.settings.passwordMismatch : '';
  const missingCurrent = submitted && current === '' ? t.settings.currentPasswordRequired : '';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setFormError('');
    setCurrentError('');
    // Focus goes to the first field to fix, once it shows (and announces) its error.
    const focus = (ref: RefObject<HTMLInputElement>) => { requestAnimationFrame(() => ref.current?.focus()); };
    const firstInvalid = current === '' ? currentRef : problems.next ? nextRef : problems.confirm ? confirmRef : null;
    if (firstInvalid) {
      focus(firstInvalid);
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ success: boolean; token: string }>('/v1/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
        session: identity,
      });
      // Every earlier token is now refused: keep this device signed in with the new one.
      setToken(res.token);
      setCurrent('');
      setNext('');
      setConfirm('');
      setSubmitted(false);
      toast({ tone: 'success', title: t.settings.passwordChanged, description: t.settings.passwordChangedDesc });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && err.code === INVALID_PASSWORD_CODE) {
        setCurrentError(t.settings.wrongCurrentPassword);
        focus(currentRef);
      } else if (err instanceof ApiError && err.code === SESSION_CHANGED_CODE) {
        setFormError(t.settings.sessionChanged);
      } else if (err instanceof ApiError && err.status === 429) {
        setFormError(t.settings.tooManyAttempts);
      } else {
        setFormError(err instanceof Error && err.message ? `${t.settings.failedChangePassword}: ${err.message}` : t.settings.failedChangePassword);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard title={t.settings.passwordTitle} description={t.settings.passwordDesc}>
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-5">
        {/* Lets password managers pair the new password with the account. */}
        <input type="text" name="username" autoComplete="username" className="hidden" tabIndex={-1} aria-hidden="true" readOnly value="" />
        <Input
          ref={currentRef}
          label={t.settings.currentPassword}
          type="password"
          autoComplete="current-password"
          // Locked while the change is sent: success clears exactly what was sent.
          disabled={saving}
          value={current}
          onChange={(e) => { setCurrent(e.target.value); setCurrentError(''); }}
          error={currentError || missingCurrent}
          wrapperClassName="md:max-w-[calc(50%-0.625rem)]"
        />
        <div className="grid gap-5 md:grid-cols-2">
          <Input
            ref={nextRef}
            label={t.settings.newPassword}
            type="password"
            autoComplete="new-password"
            disabled={saving}
            value={next}
            maxLength={PASSWORD_MAX + 1}
            onChange={(e) => setNext(e.target.value)}
            hint={t.settings.newPasswordHint.replace('{count}', String(PASSWORD_MIN))}
            error={nextError}
          />
          <Input
            ref={confirmRef}
            label={t.settings.confirmPassword}
            type="password"
            autoComplete="new-password"
            disabled={saving}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={confirmError}
          />
        </div>
        {formError && <p role="alert" className="text-sm font-semibold text-danger">{formError}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" loading={saving}>{t.settings.changePassword}</Button>
          <p className="text-xs text-fg-subtle">{t.settings.passwordSignsOutOthers}</p>
        </div>
      </form>
    </SettingsCard>
  );
}

/* ─── Sessions ─────────────────────────────────────────────── */

function SessionsCard() {
  const { t } = useT();
  const { toast } = useToast();
  const { identity } = useSettingsSession();
  const [confirming, setConfirming] = useState(false);

  const signOutOthers = async () => {
    try {
      const res = await api<{ success: boolean; token: string }>('/v1/auth/logout-all', { method: 'POST', body: '{}', session: identity });
      setToken(res.token);
    } catch (err) {
      const message = writeErrorMessage(err, t);
      throw new Error(message ? `${t.settings.failedSignOutOthers}: ${message}` : t.settings.failedSignOutOthers);
    }
    setConfirming(false);
    toast({ tone: 'success', title: t.settings.signedOutOthers });
  };

  return (
    <SettingsCard title={t.settings.sessionsTitle} description={t.settings.sessionsDesc}>
      <Button icon={<IconLogOut size={16} />} onClick={() => setConfirming(true)}>
        {t.settings.signOutOthers}
      </Button>
      <p className="mt-3 text-xs text-fg-subtle">{t.assistants.account}</p>
      <Link to="/assistants" className={buttonClasses({ variant: 'link', className: 'mt-1' })}>{t.assistants.ask} →</Link>
      {confirming && (
        <ConfirmDialog
          title={t.settings.signOutOthersTitle}
          description={t.settings.signOutOthersDesc}
          confirmLabel={t.settings.signOutOthersConfirm}
          destructive={false}
          onConfirm={signOutOthers}
          onClose={() => setConfirming(false)}
        />
      )}
    </SettingsCard>
  );
}
