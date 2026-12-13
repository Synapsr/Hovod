import { useId, useMemo, useState, type SyntheticEvent } from 'react';
import type { AssetDetail } from '../lib/types.js';
import { useSettings } from '../lib/settings-context.js';
import { playerAccent } from '../lib/accent.js';
import { useT } from '../lib/i18n/index.js';
import type { Translations } from '../lib/i18n/index.js';
import { Checkbox, CopyField, IconChevronRight, Input, Modal, ModalBody, Switch } from './ui/index.js';

type ColorKey = keyof Translations['share'] & `color${string}`;

const PRESET_COLORS: Array<{ labelKey: ColorKey; value: string }> = [
  { labelKey: 'colorIndigo', value: '#6366f1' },
  { labelKey: 'colorBlue', value: '#3b82f6' },
  { labelKey: 'colorCyan', value: '#06b6d4' },
  { labelKey: 'colorEmerald', value: '#10b981' },
  { labelKey: 'colorAmber', value: '#f59e0b' },
  { labelKey: 'colorRose', value: '#f43f5e' },
  { labelKey: 'colorPurple', value: '#a855f7' },
  { labelKey: 'colorWhite', value: '#ffffff' },
];

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  asset: AssetDetail;
  manifest: string;
}

/**
 * Keys pressed after a click inside the preview go to the embedded document,
 * which the dialog's Escape handler cannot see. The preview is same-origin, so
 * pass an Escape the player did not use back to the page.
 */
function forwardEscape(e: SyntheticEvent<HTMLIFrameElement>) {
  try {
    e.currentTarget.contentWindow?.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented) return;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
  } catch {
    /* not reachable: Escape works again once focus leaves the preview */
  }
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** `w/h` reduced (e.g. 1920x1080 → "16/9") from the largest rendition; 16/9 when unknown. */
function assetAspectRatio(asset: AssetDetail): { css: string } {
  const best = [...(asset.renditions ?? [])]
    .filter((r) => r.width > 0 && r.height > 0)
    .sort((a, b) => b.height - a.height)[0];
  if (!best) return { css: '16/9' };
  const d = gcd(best.width, best.height);
  return { css: `${best.width / d}/${best.height / d}` };
}

export function ShareModal({ open, onClose, asset, manifest }: ShareModalProps) {
  const { t } = useT();
  const { settings } = useSettings();
  const [devOpen, setDevOpen] = useState(false);
  const devId = useId();

  // Embed customization — default to the accent the player draws for this org
  const orgAccent = playerAccent(settings.primaryColor);
  const [color, setColor] = useState(orgAccent);
  const [showTitle, setShowTitle] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [autoplay, setAutoplay] = useState(false);
  const [mutedOpt, setMutedOpt] = useState(false);
  const [loop, setLoop] = useState(false);
  const [captions, setCaptions] = useState(false);

  const aspect = useMemo(() => assetAspectRatio(asset), [asset]);

  const effectiveTitle = showTitle ? (customTitle || asset.title || '') : '';

  const previewQs = useMemo(() => {
    const params = new URLSearchParams();
    if (color !== orgAccent) params.set('color', color);
    if (effectiveTitle) params.set('title', effectiveTitle);
    if (autoplay) params.set('autoplay', '1');
    if (mutedOpt) params.set('muted', '1');
    if (loop) params.set('loop', '1');
    if (captions) params.set('cc', '1');
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [color, effectiveTitle, orgAccent, autoplay, mutedOpt, loop, captions]);

  const embedUrl = useMemo(() => {
    if (!asset.playbackId) return '';
    return `${window.location.origin}/embed/${asset.playbackId}${previewQs}`;
  }, [asset.playbackId, previewQs]);

  const iframeCode = useMemo(() => {
    if (!embedUrl) return '';
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const titleAttr = esc(effectiveTitle || 'Video player');
    return `<iframe src="${esc(embedUrl)}" title="${titleAttr}" style="aspect-ratio:${aspect.css};width:100%;border:0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  }, [embedUrl, effectiveTitle, aspect.css]);

  if (!open) return null;

  return (
    <Modal title={t.share.embedVideo} onClose={onClose} size="lg">
      <ModalBody className="space-y-5">
        {/* Live preview */}
        <div className="relative mx-auto w-full overflow-hidden rounded-lg bg-black" style={{ aspectRatio: aspect.css, maxHeight: '45vh' }}>
          <iframe
            key={previewQs}
            src={`/embed/${asset.playbackId}${previewQs}`}
            title={t.share.embedPreview}
            // A preview only: out of the Tab order, and never the dialog's first focus.
            tabIndex={-1}
            onLoad={forwardEscape}
            className="absolute inset-0 h-full w-full border-0"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            sandbox="allow-scripts allow-same-origin"
            referrerPolicy="no-referrer"
          />
        </div>

        {/* Accent color */}
        <fieldset>
          <legend className="mb-2 text-xs font-semibold text-fg-subtle">{t.share.accentColor}</legend>
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_COLORS.map((preset) => {
              const name = t.share[preset.labelKey];
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setColor(preset.value)}
                  aria-pressed={color === preset.value}
                  className={`h-7 w-7 rounded-full border-2 transition-transform motion-safe:hover:scale-110 ${
                    color === preset.value ? 'border-fg motion-safe:scale-110' : 'border-transparent hover:border-border-emphasis'
                  }`}
                  style={{ backgroundColor: preset.value }}
                  aria-label={name}
                  title={name}
                />
              );
            })}
            <label className="relative h-7 w-7 cursor-pointer rounded-full has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring" title={t.share.customColor}>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="sr-only"
                aria-label={t.share.customColor}
              />
              <span
                aria-hidden="true"
                className="block h-7 w-7 rounded-full border-2 border-dashed border-border-hover transition-colors hover:border-fg-muted"
                style={{ background: 'conic-gradient(from 0deg, #f43f5e, #f59e0b, #10b981, #3b82f6, #a855f7, #f43f5e)' }}
              />
            </label>
          </div>
        </fieldset>

        {/* Title overlay */}
        <div className="space-y-2">
          <Switch
            label={t.share.showTitleOverlay}
            checked={showTitle}
            onCheckedChange={setShowTitle}
            size="sm"
          />
          {showTitle && (
            <Input
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={asset.title}
              aria-label={t.share.customTitle}
              inputSize="sm"
            />
          )}
        </div>

        {/* Playback options */}
        <fieldset>
          <legend className="mb-2 text-xs font-semibold text-fg-subtle">{t.share.options}</legend>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {([
              [t.share.autoplay, autoplay, setAutoplay],
              [t.share.muted, mutedOpt, setMutedOpt],
              [t.share.loop, loop, setLoop],
              [t.share.captions, captions, setCaptions],
            ] as Array<[string, boolean, (v: boolean) => void]>).map(([label, value, set]) => (
              <Checkbox key={label} label={label} checked={value} onChange={(e) => set(e.target.checked)} />
            ))}
          </div>
        </fieldset>

        {/* Embed code */}
        <div>
          <CopyField label={t.share.embedCode} value={iframeCode} />
          <p className="mt-2 text-[11px] leading-relaxed text-fg-subtle">{t.share.embedParamsHint}</p>
        </div>

        {/* Developer section, collapsible */}
        <div>
          <button
            type="button"
            onClick={() => setDevOpen(!devOpen)}
            aria-expanded={devOpen}
            aria-controls={devId}
            className="flex items-center gap-2 rounded-sm text-xs font-semibold text-fg-subtle transition-colors hover:text-fg-secondary"
          >
            <IconChevronRight size={14} className={`transition-transform motion-reduce:transition-none ${devOpen ? 'rotate-90' : ''}`} />
            {t.share.developer}
          </button>
          {devOpen && (
            <div id={devId} className="mt-3 space-y-4 border-l border-border pl-5">
              <CopyField label={t.share.directEmbedUrl} value={embedUrl} />
              {manifest && <CopyField label={t.share.hlsManifest} value={manifest} />}
            </div>
          )}
        </div>
      </ModalBody>
    </Modal>
  );
}
