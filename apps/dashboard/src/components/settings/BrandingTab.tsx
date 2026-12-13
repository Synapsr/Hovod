import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api } from '../../lib/api.js';
import { useT } from '../../lib/i18n/index.js';
import { useSettings } from '../../lib/settings-context.js';
import type { PlatformSettings } from '../../lib/types.js';
import { useSubscription } from '../SubscriptionGate.js';
import { cn, IconMoon, IconSun, Skeleton, useToast } from '../ui/index.js';
import { AccentPicker } from './AccentPicker.js';
import { BrandPreview } from './BrandPreview.js';
import { LogoField } from './LogoField.js';
import { SettingsCard } from './SettingsCard.js';
import { SaveBar } from './unsaved.js';

type BrandingDraft = Partial<Pick<PlatformSettings, 'primaryColor' | 'theme'>>;
type PublicTheme = PlatformSettings['theme'];

/**
 * Accent colour, public page theme and logo. The colour and theme are drafts
 * shown in the preview only; the app picks them up once saved. The logo is
 * uploaded or removed right away.
 */
export function BrandingTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useT();
  const { toast } = useToast();
  const { settings, loading, refetch } = useSettings();
  const { me } = useSubscription();
  const [draft, setDraft] = useState<BrandingDraft>({});
  const [saving, setSaving] = useState(false);

  const primaryColor = (draft.primaryColor ?? settings.primaryColor).toLowerCase();
  const theme = draft.theme ?? settings.theme;
  const changes: BrandingDraft = {};
  if (primaryColor !== settings.primaryColor.toLowerCase()) changes.primaryColor = primaryColor;
  if (theme !== settings.theme) changes.theme = theme;
  const dirty = Object.keys(changes).length > 0;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const save = async () => {
    if (!dirty) return;
    setSaving(true);
    try {
      await api<PlatformSettings>('/v1/settings', { method: 'PATCH', body: JSON.stringify(changes) });
      // Applies the saved accent to the whole app.
      await refetch();
      setDraft({});
      toast({ tone: 'success', title: t.settings.settingsSaved });
    } catch (err) {
      toast({ tone: 'danger', title: t.settings.failedSave, description: err instanceof Error ? err.message : undefined });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <BrandingSkeleton />;

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <SettingsCard title={t.settings.accentTitle} description={t.settings.accentDesc} className="lg:col-start-1">
          <AccentPicker value={primaryColor} onChange={(hex) => setDraft((d) => ({ ...d, primaryColor: hex }))} />
        </SettingsCard>

        <div className="lg:sticky lg:top-6 lg:col-start-2 lg:row-span-3 lg:row-start-1">
          <SettingsCard title={t.settings.previewTitle}>
            <BrandPreview accent={primaryColor} theme={theme} logoUrl={settings.logoUrl} orgName={me?.org.name ?? ''} />
          </SettingsCard>
        </div>

        <SettingsCard title={t.settings.publicTheme} description={t.settings.themeDesc} className="lg:col-start-1">
          <ThemeChoice value={theme} onChange={(next) => setDraft((d) => ({ ...d, theme: next }))} />
        </SettingsCard>

        <SettingsCard title={t.settings.logo} description={t.settings.logoDesc} className="lg:col-start-1">
          <LogoField logoUrl={settings.logoUrl} onChanged={refetch} />
        </SettingsCard>
      </div>

      <SaveBar dirty={dirty} saving={saving} onSave={save} onRevert={() => setDraft({})} />
    </>
  );
}

/** Dark / Light as a radio group (arrow keys move the choice). */
function ThemeChoice({ value, onChange }: { value: PublicTheme; onChange: (theme: PublicTheme) => void }) {
  const { t } = useT();
  const groupRef = useRef<HTMLDivElement>(null);
  const options: { value: PublicTheme; label: string; icon: JSX.Element }[] = [
    { value: 'dark', label: t.settings.dark, icon: <IconMoon size={16} /> },
    { value: 'light', label: t.settings.light, icon: <IconSun size={16} /> },
  ];

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const next = value === 'dark' ? 'light' : 'dark';
    onChange(next);
    groupRef.current?.querySelector<HTMLElement>(`[data-value="${next}"]`)?.focus();
  };

  return (
    <div ref={groupRef} role="radiogroup" aria-label={t.settings.publicTheme} onKeyDown={onKeyDown} className="grid grid-cols-2 gap-3 sm:max-w-sm">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            data-value={o.value}
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex flex-col gap-2 rounded-lg border p-2 text-left transition-colors duration-150',
              selected ? 'border-accent-text bg-accent-subtle' : 'border-border hover:border-border-hover',
            )}
          >
            <span data-theme={o.value} aria-hidden="true" className="flex h-12 flex-col gap-1 rounded-md border border-border bg-background p-1.5">
              <span className="h-1.5 w-2/3 rounded-full bg-fg/70" />
              <span className="flex-1 rounded-sm bg-surface-raised" />
            </span>
            <span className="flex items-center gap-1.5 px-0.5 text-sm font-semibold text-fg">
              {o.icon}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function BrandingSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]" aria-busy="true">
      <div className="space-y-6">
        <Skeleton className="h-48 rounded-lg" />
        <Skeleton className="h-36 rounded-lg" />
        <Skeleton className="h-36 rounded-lg" />
      </div>
      <Skeleton className="h-80 rounded-lg" />
    </div>
  );
}
