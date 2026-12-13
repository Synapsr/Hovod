import { useEffect, useId, useRef, useState } from 'react';
import type { AssetDetail, AssetPublicSettings } from '../../lib/types.js';
import { useT } from '../../lib/i18n/index.js';
import { Button, Card, Switch } from '../ui/index.js';
import { RichTextEditor } from '../RichTextEditor.js';
import { DEFAULT_PUBLIC_SETTINGS, useUpdateAsset } from './data.js';
import { SaveStatus, type SaveState } from './SaveStatus.js';
import { IconImage } from './icons.js';
import { useReportDirty } from './unsaved.js';

const DESCRIPTION_MAX = 2000;

interface OverviewTabProps {
  asset: AssetDetail;
  onChangeThumbnail: () => void;
  /** Cache-busting version of the poster after a change. */
  posterVersion: number;
}

export function OverviewTab({ asset, onChangeThumbnail, posterVersion }: OverviewTabProps) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-6">
        <DescriptionCard asset={asset} />
        <PublicPageCard asset={asset} />
      </div>
      <ThumbnailCard asset={asset} onChange={onChangeThumbnail} posterVersion={posterVersion} />
    </div>
  );
}

/* ─── Description, edited in place ───────────────────────── */

function DescriptionCard({ asset }: { asset: AssetDetail }) {
  const { t } = useT();
  const labelId = useId();
  const update = useUpdateAsset(asset.id);
  const saved = asset.description ?? '';
  const [draft, setDraft] = useState(saved);
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  const dirty = draft !== saved;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useReportDirty('description', dirty);

  // Another tab or the settings dialog changed it: adopt it unless the user is typing.
  useEffect(() => {
    if (state !== 'dirty' && state !== 'saving') setDraft(saved);
    // Only when the saved value changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

  const save = () => {
    if (update.isPending) return;
    const sent = draft;
    setState('saving');
    setError(null);
    update.mutate({ description: sent }, {
      // Text typed while the save was running is kept, and still unsaved.
      onSuccess: () => setState(draftRef.current !== sent ? 'dirty' : 'saved'),
      onError: (err) => {
        setState('error');
        setError(err instanceof Error && err.message ? err.message : null);
      },
    });
  };

  return (
    <Card>
      <h2 id={labelId} className="text-base font-bold tracking-[-0.02em] text-fg">{t.videoSettings.description}</h2>
      <p className="mt-1 text-[13px] text-fg-muted">{t.videoDetail.descriptionHint}</p>
      <div className="mt-3">
        <RichTextEditor
          value={draft}
          onChange={(html) => {
            setDraft(html);
            setState((prev) => (prev === 'saving' ? prev : html !== saved ? 'dirty' : 'idle'));
          }}
          placeholder={t.videoSettings.descriptionPlaceholder}
          maxLength={DESCRIPTION_MAX}
          labelledBy={labelId}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <SaveStatus state={state} error={error} className="mr-auto" />
        {dirty && (
          <Button
            variant="ghost"
            size="sm"
            disabled={update.isPending}
            onClick={() => {
              setDraft(saved);
              setState('idle');
            }}
          >
            {t.videoDetail.discard}
          </Button>
        )}
        <Button variant="primary" size="sm" onClick={save} disabled={!dirty} loading={update.isPending}>
          {t.common.save}
        </Button>
      </div>
    </Card>
  );
}

/* ─── Public page options (saved on each switch) ─────────── */

const OPTIONS: Array<{ key: keyof AssetPublicSettings; label: 'allowDownload' | 'showTranscript' | 'showChapters' | 'showComments'; desc: 'allowDownloadDesc' | 'showTranscriptDesc' | 'showChaptersDesc' | 'showCommentsDesc' }> = [
  { key: 'showComments', label: 'showComments', desc: 'showCommentsDesc' },
  { key: 'showChapters', label: 'showChapters', desc: 'showChaptersDesc' },
  { key: 'showTranscript', label: 'showTranscript', desc: 'showTranscriptDesc' },
  { key: 'allowDownload', label: 'allowDownload', desc: 'allowDownloadDesc' },
];

export function PublicPageCard({ asset, only }: { asset: AssetDetail; only?: Array<keyof AssetPublicSettings> }) {
  const { t } = useT();
  const update = useUpdateAsset(asset.id);
  const current = { ...DEFAULT_PUBLIC_SETTINGS, ...(asset.publicSettings ?? {}) };
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  const options = only ? OPTIONS.filter((o) => only.includes(o.key)) : OPTIONS;

  const toggle = (key: keyof AssetPublicSettings, value: boolean) => {
    setState('saving');
    setError(null);
    update.mutate({ publicSettings: { ...current, [key]: value } }, {
      onSuccess: () => setState('saved'),
      onError: (err) => {
        setState('error');
        setError(err instanceof Error && err.message ? err.message : null);
      },
    });
  };

  const body = (
    <div className="space-y-4">
      {options.map((o) => (
        <Switch
          key={o.key}
          label={t.videoSettings[o.label]}
          description={t.videoSettings[o.desc]}
          checked={current[o.key]}
          disabled={update.isPending}
          onCheckedChange={(v) => toggle(o.key, v)}
        />
      ))}
    </div>
  );

  if (only) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {body}
        <SaveStatus state={state} error={error} />
      </div>
    );
  }

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold tracking-[-0.02em] text-fg">{t.videoSettings.publicPage}</h2>
        <SaveStatus state={state} error={error} />
      </div>
      <p className="mb-4 mt-1 text-[13px] text-fg-muted">{t.videoDetail.publicPageHint}</p>
      {body}
    </Card>
  );
}

/* ─── Thumbnail ──────────────────────────────────────────── */

function ThumbnailCard({ asset, onChange, posterVersion }: { asset: AssetDetail; onChange: () => void; posterVersion: number }) {
  const { t } = useT();
  const ready = asset.status === 'ready';
  const src = asset.thumbnailUrl ? `${asset.thumbnailUrl}${posterVersion ? `${asset.thumbnailUrl.includes('?') ? '&' : '?'}v=${posterVersion}` : ''}` : null;
  return (
    <Card className="h-fit">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-bold tracking-[-0.02em] text-fg">{t.thumbnailModal.title}</h2>
        <span className="text-xs font-semibold text-fg-subtle">
          {asset.hasCustomThumbnail ? t.thumbnailModal.custom : t.thumbnailModal.auto}
        </span>
      </div>
      <div className="mt-3 flex aspect-video items-center justify-center overflow-hidden rounded-md border border-border bg-surface-raised">
        {src ? (
          <img src={src} alt={t.videoDetail.thumbnailAlt} className="h-full w-full object-contain" />
        ) : (
          <IconImage size={28} className="text-fg-faint" />
        )}
      </div>
      <Button
        className="mt-3 w-full"
        icon={<IconImage size={16} />}
        onClick={onChange}
        disabled={!ready}
      >
        {t.videoDetail.changeThumbnail}
      </Button>
      {!ready && <p className="mt-2 text-xs text-fg-subtle">{t.videoDetail.thumbnailWhenReady}</p>}
    </Card>
  );
}
