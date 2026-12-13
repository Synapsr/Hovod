import { useEffect, useId, useMemo, useState, type SyntheticEvent } from 'react';
import type { AssetDetail } from '../lib/types.js';
import { useSettings } from '../lib/settings-context.js';
import { playerAccent } from '../lib/accent.js';
import { useT } from '../lib/i18n/index.js';
import type { Translations } from '../lib/i18n/index.js';
import { Badge, Checkbox, CopyField, IconChevronRight, Input, Modal, ModalBody, Switch, TabPanel, Tabs, buttonClasses } from './ui/index.js';
import { videoAspect } from './video-detail/media.js';
import { parseTimecode } from './video-detail/ChapterEditor.js';
import { DEFAULT_PUBLIC_SETTINGS } from './video-detail/data.js';
import { IconExternalLink } from './video-detail/icons.js';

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

/** The value, once it has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** One dialog for both audiences: a link to the public page, or a player to embed. */
export function ShareModal({ open, onClose, asset, manifest }: ShareModalProps) {
  const { t } = useT();
  const [tab, setTab] = useState('link');
  if (!open) return null;

  return (
    <Modal title={t.share.title} onClose={onClose} size="xl">
      <ModalBody className="pt-3">
        <Tabs
          label={t.share.title}
          value={tab}
          onValueChange={setTab}
          items={[
            { value: 'link', label: t.share.tabLink },
            { value: 'embed', label: t.share.tabEmbed },
          ]}
        >
          <TabPanel value="link" className="pt-5">
            <LinkPanel asset={asset} />
          </TabPanel>
          <TabPanel value="embed" className="pt-5">
            <EmbedPanel asset={asset} manifest={manifest} />
          </TabPanel>
        </Tabs>
      </ModalBody>
    </Modal>
  );
}

function LinkPanel({ asset }: { asset: AssetDetail }) {
  const { t } = useT();
  const url = `${window.location.origin}/watch/${asset.playbackId}`;
  const ps = { ...DEFAULT_PUBLIC_SETTINGS, ...(asset.publicSettings ?? {}) };
  const features: Array<[string, boolean]> = [
    [t.videoSettings.showComments, ps.showComments],
    [t.videoSettings.showChapters, ps.showChapters],
    [t.videoSettings.showTranscript, ps.showTranscript],
    [t.videoSettings.allowDownload, ps.allowDownload],
  ];
  return (
    <div className="space-y-5">
      <p className="text-sm text-fg-muted">{t.share.linkIntro}</p>
      <CopyField label={t.share.watchPageLink} value={url} />
      <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
        <IconExternalLink size={15} />
        {t.share.openPage}
        <span className="sr-only">{t.ui.opensInNewTab}</span>
      </a>
      <div>
        <p className="mb-2 text-xs font-semibold text-fg-subtle">{t.share.onPublicPage}</p>
        <ul className="flex flex-wrap gap-2">
          {features.map(([label, on]) => (
            <li key={label}>
              <Badge tone={on ? 'success' : 'neutral'}>
                {label}
                <span className="font-medium opacity-80">· {on ? t.share.on : t.share.off}</span>
              </Badge>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-fg-subtle">{t.share.publicOptionsHint}</p>
      </div>
    </div>
  );
}

function EmbedPanel({ asset, manifest }: { asset: AssetDetail; manifest: string }) {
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
  const [startAt, setStartAt] = useState('');

  const aspectCss = videoAspect(asset.renditions)?.css ?? '16/9';
  const startSec = parseTimecode(startAt);
  const startInvalid = startAt.trim() !== '' && startSec === null;

  const effectiveTitle = showTitle ? (customTitle || asset.title || '') : '';

  const qs = useMemo(() => {
    const params = new URLSearchParams();
    if (color !== orgAccent) params.set('color', color);
    if (effectiveTitle) params.set('title', effectiveTitle);
    if (autoplay) params.set('autoplay', '1');
    // Browsers only autoplay muted video: autoplay implies muted.
    if (mutedOpt || autoplay) params.set('muted', '1');
    if (loop) params.set('loop', '1');
    if (captions) params.set('cc', '1');
    if (startSec) params.set('t', String(Math.floor(startSec)));
    const s = params.toString();
    return s ? `?${s}` : '';
  }, [color, effectiveTitle, orgAccent, autoplay, mutedOpt, loop, captions, startSec]);

  // Typing a title or a time must not reload the preview on every key.
  const previewQs = useDebounced(qs, 400);
  const previewSrc = `/embed/${asset.playbackId}${previewQs}${previewQs ? '&' : '?'}owner=1`;

  const embedUrl = asset.playbackId ? `${window.location.origin}/embed/${asset.playbackId}${qs}` : '';

  const iframeCode = useMemo(() => {
    if (!embedUrl) return '';
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const titleAttr = esc(effectiveTitle || asset.title || t.share.embedPreview);
    return `<iframe src="${esc(embedUrl)}" title="${titleAttr}" style="aspect-ratio:${aspectCss};width:100%;border:0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  }, [embedUrl, effectiveTitle, asset.title, aspectCss, t.share.embedPreview]);

  return (
    <div className="space-y-5">
      {/* Live preview: owner=1 keeps these plays out of the analytics. */}
      <div className="mx-auto overflow-hidden rounded-lg bg-black" style={{ aspectRatio: aspectCss, maxHeight: '40vh', maxWidth: '100%' }}>
        <iframe
          key={previewQs}
          src={previewSrc}
          title={t.share.embedPreview}
          // A preview only: out of the Tab order, and never the dialog's first focus.
          tabIndex={-1}
          onLoad={forwardEscape}
          className="h-full w-full border-0"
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
        <Switch label={t.share.showTitleOverlay} checked={showTitle} onCheckedChange={setShowTitle} size="sm" />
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
          <Checkbox label={t.share.autoplay} checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} />
          <Checkbox label={t.share.muted} checked={mutedOpt || autoplay} disabled={autoplay} onChange={(e) => setMutedOpt(e.target.checked)} />
          <Checkbox label={t.share.loop} checked={loop} onChange={(e) => setLoop(e.target.checked)} />
          <Checkbox label={t.share.captions} checked={captions} onChange={(e) => setCaptions(e.target.checked)} />
        </div>
        {autoplay && <p className="mt-2 text-xs text-fg-subtle">{t.share.autoplayMutedHint}</p>}
      </fieldset>

      <Input
        label={t.share.startAt}
        hint={t.share.startAtHint}
        error={startInvalid ? t.share.startAtInvalid : undefined}
        value={startAt}
        onChange={(e) => setStartAt(e.target.value)}
        placeholder="0:00"
        inputSize="sm"
        inputMode="numeric"
        className="font-mono"
        wrapperClassName="max-w-[12rem]"
      />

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
    </div>
  );
}
