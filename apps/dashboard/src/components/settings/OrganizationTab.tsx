import { useEffect, useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { useT } from '../../lib/i18n/index.js';
import { useServerConfig } from '../../lib/server-config.js';
import { useSettings } from '../../lib/settings-context.js';
import type { PlatformSettings } from '../../lib/types.js';
import { ME_QUERY_KEY, useSubscription } from '../SubscriptionGate.js';
import { Badge, Button, CopyField, EmptyState, IconCircleAlert, IconCircleCheck, IconInfo, Input, Skeleton, Switch, useToast } from '../ui/index.js';
import { LoadFailed, ReadOnlyNotice, RefreshFailed } from './notices.js';
import { canManageOrg, settleDraft } from './rules.js';
import { useSettingsSession, writeErrorMessage } from './session.js';
import { SettingsCard } from './SettingsCard.js';
import { SaveBar } from './unsaved.js';

interface OrgData {
  id: string;
  name: string;
  slug: string;
}

interface OrgDraft {
  name?: string;
  aiAutoTranscribe?: boolean;
  aiAutoChapter?: boolean;
}

const NAME_MAX = 255;

/**
 * Name, slug and ID of the organization, and the AI defaults for new uploads
 * with the server's real AI status. One save bar for both, shown to owners and
 * admins only: members see the same values read-only.
 */
export function OrganizationTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useT();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { identity, changed: sessionChanged } = useSettingsSession();
  const orgId = identity?.orgId;
  const { me } = useSubscription();
  const { settings, loading: settingsLoading, loaded: settingsLoaded, error: settingsError, refetch: refetchSettings, replace } = useSettings();
  const canEdit = canManageOrg(me?.org.role);
  const nameId = useId();
  const [retrying, setRetrying] = useState(false);

  const orgQuery = useQuery({
    queryKey: ['org-settings', orgId],
    enabled: !!orgId,
    queryFn: () => api<OrgData>(`/v1/orgs/${orgId}`),
  });
  const org = orgQuery.data;

  const [draft, setDraft] = useState<OrgDraft>({});
  const [saving, setSaving] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);

  const effective = canEdit ? draft : {};
  const name = effective.name ?? org?.name ?? '';
  const aiAutoTranscribe = effective.aiAutoTranscribe ?? settings.aiAutoTranscribe;
  const aiAutoChapter = effective.aiAutoChapter ?? settings.aiAutoChapter;

  const nameChanged = !!org && name.trim() !== org.name;
  const settingsChanges: Partial<PlatformSettings> = {};
  if (aiAutoTranscribe !== settings.aiAutoTranscribe) settingsChanges.aiAutoTranscribe = aiAutoTranscribe;
  if (aiAutoChapter !== settings.aiAutoChapter) settingsChanges.aiAutoChapter = aiAutoChapter;
  const dirty = canEdit && (nameChanged || Object.keys(settingsChanges).length > 0);
  const nameError = nameChanged && name.trim() === '' ? t.settings.nameRequired : '';

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const revert = () => {
    setDraft({});
    setNameTouched(false);
  };

  const save = async () => {
    if (!dirty || nameError || !orgId) return;
    setSaving(true);
    const failures: string[] = [];
    // Two endpoints: a failure on one keeps its draft and still saves the other.
    // Each success drops only what it sent, so edits made meanwhile stay unsaved.
    if (nameChanged) {
      const submittedName = draft.name;
      try {
        const saved = await api<OrgData>(`/v1/orgs/${orgId}`, { method: 'PATCH', body: JSON.stringify({ name: name.trim() }), session: identity });
        queryClient.setQueryData(['org-settings', orgId], saved);
        setDraft((d) => settleDraft(d, { name: submittedName }));
        // The org switcher and the account menu show the name too.
        void queryClient.invalidateQueries({ queryKey: ['orgs'] });
        void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
      } catch (err) {
        failures.push(writeErrorMessage(err, t) ?? t.settings.failedUpdateName);
      }
    }
    const submittedSettings = { ...settingsChanges };
    if (Object.keys(submittedSettings).length > 0) {
      try {
        const saved = await api<PlatformSettings>('/v1/settings', { method: 'PATCH', body: JSON.stringify(submittedSettings), session: identity });
        replace(saved);
        setDraft((d) => settleDraft(d, submittedSettings));
      } catch (err) {
        failures.push(writeErrorMessage(err, t) ?? t.settings.failedSave);
      }
    }
    setSaving(false);
    if (failures.length === 0) {
      setNameTouched(false);
      toast({ tone: 'success', title: t.settings.settingsSaved });
    } else {
      toast({ tone: 'danger', title: t.settings.failedSave, description: failures.join(' · ') });
    }
  };

  const retrySettings = async () => {
    setRetrying(true);
    await refetchSettings();
    setRetrying(false);
  };

  if (orgQuery.isPending || settingsLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-64 rounded-lg" />
        <Skeleton className="h-48 rounded-lg" />
      </div>
    );
  }

  if (!org) {
    return (
      <div className="py-12">
        <EmptyState
          icon={<IconCircleAlert size={28} className="text-danger" />}
          title={t.settings.failedLoadSettings}
          action={<Button onClick={() => orgQuery.refetch()} loading={orgQuery.isFetching}>{t.common.retry}</Button>}
        />
      </div>
    );
  }

  // Without the real AI defaults, editing would start from defaults posing as settings.
  if (!settingsLoaded) return <LoadFailed onRetry={retrySettings} retrying={retrying} />;

  return (
    <>
      <div className="space-y-6">
        {!canEdit && <ReadOnlyNotice />}
        {settingsError && <RefreshFailed onRetry={retrySettings} retrying={retrying} />}
        {orgQuery.isError && <RefreshFailed onRetry={() => { void orgQuery.refetch(); }} retrying={orgQuery.isFetching} />}
        <SettingsCard title={t.settings.orgDetails} description={t.settings.orgDetailsDesc}>
          <div className="grid gap-5 md:grid-cols-2">
            <Input
              id={nameId}
              label={t.settings.name}
              value={name}
              maxLength={NAME_MAX}
              autoComplete="organization"
              readOnly={!canEdit}
              error={nameTouched ? nameError : ''}
              onChange={(e) => { if (canEdit) setDraft((d) => ({ ...d, name: e.target.value })); }}
              onBlur={() => setNameTouched(true)}
            />
            <Input label={t.settings.slug} value={org.slug} readOnly hint={t.settings.slugHint} className="font-mono text-[13px]" />
            <div className="flex flex-col gap-1.5">
              {/* Same label style as the fields beside it; the copy field keeps its own label for screen readers. */}
              <span aria-hidden="true" className="text-sm font-semibold text-fg">{t.settings.orgId}</span>
              <CopyField label={t.settings.orgId} value={org.id} hideLabel />
              <p className="text-xs text-fg-subtle">{t.settings.orgIdHint}</p>
            </div>
          </div>
        </SettingsCard>

        <AiDefaults
          transcribe={aiAutoTranscribe}
          chapter={aiAutoChapter}
          readOnly={!canEdit}
          onTranscribe={(v) => setDraft((d) => ({ ...d, aiAutoTranscribe: v }))}
          onChapter={(v) => setDraft((d) => ({ ...d, aiAutoChapter: v }))}
        />
      </div>

      {canEdit && (
        <SaveBar dirty={dirty} saving={saving} canSave={!nameError && !sessionChanged} onSave={save} onRevert={revert} />
      )}
    </>
  );
}

/**
 * The defaults new uploads start with, and whether this server can run them:
 * without AI configured the switches are off and disabled, so nothing suggests
 * a transcript will appear.
 */
function AiDefaults({
  transcribe,
  chapter,
  readOnly,
  onTranscribe,
  onChapter,
}: {
  transcribe: boolean;
  chapter: boolean;
  readOnly: boolean;
  onTranscribe: (v: boolean) => void;
  onChapter: (v: boolean) => void;
}) {
  const { t } = useT();
  const { config, isLoading, isError } = useServerConfig();
  // While loading or when the status is unknown, the switches stay usable: the setting itself is still valid.
  const known = !!config && !isError;
  const aiAvailable = known ? config.aiAvailable : true;
  const chaptersAvailable = known ? config.aiAvailable && config.chaptersAvailable : true;

  const status = isLoading
    ? <Badge tone="neutral">{t.settings.aiChecking}</Badge>
    : !known
      ? <Badge tone="warning" icon={<IconCircleAlert size={14} />}>{t.settings.aiUnknown}</Badge>
      : config.aiAvailable
        ? <Badge tone="success" icon={<IconCircleCheck size={14} />}>{t.settings.aiConfigured}</Badge>
        : <Badge tone="neutral" icon={<IconInfo size={14} />}>{t.settings.aiNotConfigured}</Badge>;

  return (
    <SettingsCard title={t.settings.aiDefaults} description={t.settings.aiDefaultsDesc}>
      <div className="mb-5">{status}</div>
      {known && !config.aiAvailable && (
        <p className="mb-5 rounded-md border border-border bg-surface-raised px-3 py-2.5 text-sm text-fg-muted">
          {t.settings.aiNotConfiguredDesc}
        </p>
      )}
      <div className="space-y-5">
        <Switch
          checked={aiAvailable && transcribe}
          disabled={!aiAvailable || readOnly}
          onCheckedChange={onTranscribe}
          label={t.settings.autoTranscribe}
          description={t.settings.autoTranscribeDesc}
        />
        <Switch
          checked={chaptersAvailable && chapter}
          disabled={!chaptersAvailable || readOnly}
          onCheckedChange={onChapter}
          label={t.settings.autoChapter}
          description={known && config.aiAvailable && !config.chaptersAvailable ? t.settings.chaptersNotConfigured : t.settings.autoChapterDesc}
        />
      </div>
    </SettingsCard>
  );
}
