import { useState, type FormEvent } from 'react';
import type { AssetDetail } from '../../lib/types.js';
import { estimateRenditionSize } from '../../lib/helpers.js';
import { useT } from '../../lib/i18n/index.js';
import { Button, Card, CopyField, IconButton, IconTrash, Input } from '../ui/index.js';
import { useUpdateAsset } from './data.js';
import { codecName, formatBitrate, qualityGroups, sortedRenditions } from './media.js';
import { SaveStatus, type SaveState } from './SaveStatus.js';

/** Mirrors the API limits (`METADATA_LIMITS`). */
const METADATA_MAX_KEYS = 10;
const METADATA_MAX_LENGTH = 255;

export function DeveloperTab({ asset, manifestUrl }: { asset: AssetDetail; manifestUrl: string }) {
  const { t } = useT();
  const ready = asset.status === 'ready' && !!asset.playbackId;
  const origin = window.location.origin;

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="text-base font-bold tracking-[-0.02em] text-fg">{t.videoDetail.identifiers}</h2>
        <p className="mb-4 mt-1 text-[13px] text-fg-muted">{t.videoDetail.identifiersHint}</p>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <CopyField label={t.videoDetail.assetId} value={asset.id} />
          {asset.playbackId && <CopyField label={t.videoDetail.playbackId} value={asset.playbackId} />}
          {ready && manifestUrl && <CopyField label={t.share.hlsManifest} value={manifestUrl} className="md:col-span-2" />}
          {ready && <CopyField label={t.share.directEmbedUrl} value={`${origin}/embed/${asset.playbackId}`} className="md:col-span-2" />}
          {ready && <CopyField label={t.videoDetail.watchPageUrl} value={`${origin}/watch/${asset.playbackId}`} className="md:col-span-2" />}
        </div>
      </Card>

      <RenditionsTable asset={asset} />
      <MetadataEditor asset={asset} />
    </div>
  );
}

function RenditionsTable({ asset }: { asset: AssetDetail }) {
  const { t, fmt, locale } = useT();
  const renditions = sortedRenditions(asset.renditions);
  return (
    <Card padding="none">
      <div className="px-6 pb-3 pt-5">
        <h2 className="text-base font-bold tracking-[-0.02em] text-fg">{t.videoDetail.renditions}</h2>
        <p className="mt-1 text-[13px] text-fg-muted">
          {renditions.length
            ? fmt.plural(qualityGroups(renditions).length, t.videoDetail.qualities)
            : t.videoDetail.renditionsNone}
        </p>
      </div>
      {renditions.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[13px]">
            <thead>
              <tr className="border-y border-border bg-surface-raised/50 text-xs font-semibold text-fg-subtle">
                <th scope="col" className="px-6 py-2">{t.videoDetail.quality}</th>
                <th scope="col" className="px-3 py-2">{t.videoDetail.resolution}</th>
                <th scope="col" className="px-3 py-2">{t.videoDetail.bitrate}</th>
                <th scope="col" className="px-3 py-2">{t.videoDetail.codec}</th>
                <th scope="col" className="px-6 py-2 text-right">{t.videoDetail.size}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {renditions.map((r) => {
                const size = r.fileSizeBytes ?? (asset.durationSec ? estimateRenditionSize(r.bitrateKbps, asset.durationSec) : null);
                return (
                  <tr key={r.id}>
                    <th scope="row" className="px-6 py-2.5 font-bold text-fg">{r.quality}</th>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-fg-secondary">{r.width} × {r.height}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-fg-secondary">{formatBitrate(r.bitrateKbps, locale)}</td>
                    <td className="px-3 py-2.5 font-mono text-fg-secondary" title={r.encoder ?? undefined}>{codecName(r.codec)}</td>
                    <td className="px-6 py-2.5 text-right font-mono tabular-nums text-fg-secondary">
                      {size ? (
                        r.fileSizeBytes ? fmt.fileSize(size) : (
                          <span title={t.videoDetail.estimated}>~{fmt.fileSize(size)}<span className="sr-only"> ({t.videoDetail.estimated})</span></span>
                        )
                      ) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="h-2" />
    </Card>
  );
}

function MetadataEditor({ asset }: { asset: AssetDetail }) {
  const { t } = useT();
  const update = useUpdateAsset(asset.id);
  const entries = Object.entries(asset.customMetadata ?? {});
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const full = entries.length >= METADATA_MAX_KEYS;

  const save = (next: Record<string, string>, after?: () => void) => {
    // One save at a time: a quick double Enter must not send two requests.
    if (update.isPending) return;
    setState('saving');
    setError(null);
    update.mutate({ metadata: next }, {
      onSuccess: () => {
        setState('saved');
        after?.();
      },
      onError: (err) => {
        setState('error');
        setError(err instanceof Error && err.message ? err.message : null);
      },
    });
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    const k = key.trim();
    const v = value.trim();
    if (!k || !v) {
      setFormError(t.videoDetail.metadataBothRequired);
      return;
    }
    setFormError('');
    save({ ...(asset.customMetadata ?? {}), [k]: v }, () => {
      // Cleared only if they still hold what was saved.
      setKey((cur) => (cur.trim() === k ? '' : cur));
      setValue((cur) => (cur.trim() === v ? '' : cur));
    });
  };

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold tracking-[-0.02em] text-fg">{t.videoDetail.metadata}</h2>
        <SaveStatus state={state} error={error} />
      </div>
      <p className="mt-1 text-[13px] text-fg-muted">{t.videoDetail.metadataHint}</p>

      {entries.length === 0 ? (
        <p className="mt-4 text-sm text-fg-subtle">{t.videoDetail.metadataEmpty}</p>
      ) : (
        <dl className="mt-4 divide-y divide-border/60 rounded-md border border-border">
          {entries.map(([k, v]) => (
            <div key={k} className="flex items-center gap-3 px-3 py-2">
              <dt className="w-2/5 min-w-0 truncate font-mono text-[13px] font-semibold text-fg" title={k}>{k}</dt>
              <dd className="min-w-0 flex-1 truncate font-mono text-[13px] text-fg-secondary" title={v}>{v}</dd>
              <IconButton
                size="sm"
                label={t.videoDetail.removeMetadata.replace('{key}', k)}
                icon={<IconTrash size={15} />}
                disabled={update.isPending}
                onClick={() => {
                  const next = { ...(asset.customMetadata ?? {}) };
                  delete next[k];
                  save(next);
                }}
              />
            </div>
          ))}
        </dl>
      )}

      {full ? (
        <p className="mt-3 text-xs text-fg-subtle">{t.videoDetail.metadataFull}</p>
      ) : (
        <form onSubmit={add} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1"><Input
            aria-label={t.videoDetail.metadataKey}
            placeholder={t.videoDetail.metadataKey}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            maxLength={METADATA_MAX_LENGTH}
            className="font-mono text-[13px]"
          /></div>
          <div className="min-w-0 flex-1"><Input
            aria-label={t.videoDetail.metadataValue}
            placeholder={t.videoDetail.metadataValue}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={METADATA_MAX_LENGTH}
            className="font-mono text-[13px]"
          /></div>
          <Button type="submit" loading={update.isPending}>{t.videoDetail.addMetadata}</Button>
        </form>
      )}
      {formError && <p role="alert" className="mt-2 text-xs font-semibold text-danger">{formError}</p>}
      <p className="mt-2 text-xs text-fg-subtle">{t.videoDetail.metadataLimit}</p>
    </Card>
  );
}
