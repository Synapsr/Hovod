import { useT } from '../../lib/i18n/index.js';
import { initials } from '../ui/index.js';
import { playerAccent, scopedAccentStyle } from './accent-preview.js';

/**
 * A small, static picture of a public watch page with the chosen accent,
 * theme and logo. The accent is applied to this box only: the rest of the app
 * keeps the saved one until Save. Decorative: the caption says what it shows.
 */
export function BrandPreview({
  accent,
  theme,
  logoUrl,
  orgName,
}: {
  accent: string;
  theme: 'dark' | 'light';
  logoUrl: string | null;
  orgName: string;
}) {
  const { t } = useT();
  const playhead = playerAccent(accent);
  const name = orgName || t.settings.previewOrgFallback;

  return (
    <figure className="m-0">
      <div
        data-theme={theme}
        style={scopedAccentStyle(accent, theme)}
        aria-hidden="true"
        className="overflow-hidden rounded-lg border border-border bg-background text-fg shadow-sm select-none"
      >
        {/* Header: publisher first */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            {logoUrl ? (
              <img src={logoUrl} alt="" className="h-6 w-6 shrink-0 rounded-sm bg-surface-raised object-contain" />
            ) : (
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-sm bg-surface-raised text-[10px] font-bold text-fg-muted">
                {initials(name)}
              </span>
            )}
            <span className="truncate text-[13px] font-bold tracking-[-0.02em]">{name}</span>
          </div>
          <span className="shrink-0 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-fg">
            {t.settings.previewShare}
          </span>
        </div>

        <div className="p-3.5">
          {/* Player: footage, chapter-segmented scrubber in the player accent */}
          <div className="relative aspect-video overflow-hidden rounded-md bg-[#0b0b10]">
            <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_15%_100%,#7c3aed_0%,transparent_55%),radial-gradient(90%_80%_at_85%_10%,#f472b6_0%,transparent_60%)] opacity-80" />
            <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 to-transparent" />
            <div className="absolute inset-x-3 bottom-3">
              <div className="flex items-center gap-[3px]">
                {[0.28, 0.34, 0.22, 0.16].map((w, i) => (
                  <div key={i} className="relative h-1 overflow-hidden rounded-full bg-white/25" style={{ flexGrow: w }}>
                    <div
                      className="absolute inset-y-0 left-0 rounded-full"
                      style={{ backgroundColor: playhead, width: i === 0 ? '100%' : i === 1 ? '55%' : '0%' }}
                    />
                  </div>
                ))}
              </div>
              <div className="relative -mt-[7px] h-2.5">
                <span
                  className="absolute top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full ring-2 ring-black/30"
                  style={{ backgroundColor: playhead, left: '47%' }}
                />
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-white">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z" /></svg>
                <span className="font-mono text-[10px] font-semibold">0:08 / 0:24</span>
              </div>
            </div>
          </div>

          <p className="mt-3 truncate text-sm font-bold tracking-[-0.03em]">{t.settings.previewVideoTitle}</p>
          <p className="truncate text-[11px] text-fg-subtle">{name}</p>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {/* Active reaction pill */}
            <span className="inline-flex items-center gap-1 rounded-full border border-accent-text bg-accent-subtle px-2 py-0.5 text-[11px] font-bold text-accent-text">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 10v12" /><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" /></svg>
              8
            </span>
            <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-fg-muted">5</span>
            <span className="ml-auto text-[11px] font-semibold text-accent-text underline-offset-2">{t.settings.previewComments}</span>
          </div>

          {/* Comment composer with the accent send button */}
          <div className="mt-3 flex items-center justify-between gap-2 rounded-md border border-border-strong bg-surface px-2.5 py-1.5">
            <span className="truncate text-[11px] text-fg-faint">{t.settings.previewComposer}</span>
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 7-7 7 7" /><path d="M12 19V5" /></svg>
            </span>
          </div>
        </div>
      </div>
      <figcaption className="mt-2 text-xs text-fg-subtle">{t.settings.previewCaption}</figcaption>
    </figure>
  );
}
