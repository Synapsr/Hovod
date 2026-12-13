import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { API_BASE } from '../lib/api-base.js';
import type { Chapter, PlaybackData } from '../lib/types.js';
import { Player } from './Player.js';
import { englishEmbedMessages, type EmbedStrings } from './watch/embed-i18n.js';

const PLAYBACK_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_START_TIME = 60 * 60 * 24; // 24h

/** Letterbox colour around the footage, per the organization's public theme. */
const BACKGROUND = { dark: '#000000', light: '#ffffff' } as const;

/**
 * Embed query parameters (documented in docs/api-reference.md → "Embed parameters"):
 *   autoplay=1  attempt to play immediately (falls back to muted when blocked)
 *   muted=1     start muted
 *   loop=1      loop playback
 *   cc=1        captions on by default
 *   t=<sec>     start position in seconds
 *   color=#hex  accent color
 *   title=...   title overlay
 *   owner=1     owner preview (dashboard iframe) — playback is not counted in analytics
 */
function readEmbedParams() {
  const search = new URLSearchParams(window.location.search);
  const flag = (k: string) => {
    const v = search.get(k);
    return v === '1' || v === 'true';
  };
  const rawColor = search.get('color') || undefined;
  const rawTitle = search.get('title') || undefined;
  const rawT = search.get('t');
  const startTime = rawT !== null ? Number(rawT) : NaN;

  return {
    autoplay: flag('autoplay'),
    muted: flag('muted'),
    loop: flag('loop'),
    cc: flag('cc'),
    owner: flag('owner'),
    startTime: Number.isFinite(startTime) && startTime > 0 ? Math.min(startTime, MAX_START_TIME) : undefined,
    color: rawColor && HEX_COLOR_RE.test(rawColor) ? rawColor : undefined,
    title: rawTitle ? rawTitle.slice(0, 200) : undefined,
  };
}

function readPlaybackId(): string {
  const match = window.location.pathname.match(/\/embed\/([^/?#]+)/);
  const id = match ? decodeURIComponent(match[1]) : '';
  return PLAYBACK_ID_RE.test(id) ? id : '';
}

/** Public playback lookup — plain fetch: no auth token, no dashboard client code in the embed bundle. */
async function fetchPlayback(playbackId: string): Promise<PlaybackData> {
  const res = await fetch(`${API_BASE}/v1/playback/${playbackId}`);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  const json = await res.json();
  return json.data as PlaybackData;
}

/** Chapter marks for the seek bar; a missing or malformed file simply leaves the bar whole. */
async function fetchChapters(url: string): Promise<Chapter[]> {
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = (await res.json()) as { chapters?: unknown };
  return Array.isArray(json.chapters)
    ? (json.chapters as Chapter[]).filter((c) => c && typeof c.title === 'string' && Number.isFinite(c.startTime))
    : [];
}

export function EmbedPlayer({ strings = englishEmbedMessages.embed }: { strings?: EmbedStrings }) {
  const playbackId = useMemo(readPlaybackId, []);
  const params = useMemo(readEmbedParams, []);

  const [data, setData] = useState<PlaybackData | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [failed, setFailed] = useState(false);

  // The embed document must never scroll (html/body/#root rules live in player.css)
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.add('hovod-embed');
    return () => html.classList.remove('hovod-embed');
  }, []);

  useEffect(() => {
    if (!playbackId) {
      setFailed(true);
      return;
    }
    let cancelled = false;
    fetchPlayback(playbackId)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        if (d.ai?.chaptersUrl && d.publicSettings?.showChapters !== false) {
          fetchChapters(d.ai.chaptersUrl).then((c) => { if (!cancelled) setChapters(c); }).catch(() => {});
        }
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [playbackId]);

  const tone = data?.settings?.theme === 'light' ? 'light' : 'dark';
  const bg = BACKGROUND[tone];
  // Query param color takes priority over org settings color
  const accentColor = params.color || data?.settings?.primaryColor;

  useEffect(() => {
    document.body.style.backgroundColor = bg;
  }, [bg]);

  if (failed) {
    return (
      <div className="he-state" data-tone={tone} style={{ backgroundColor: bg }} role="alert">
        <div>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="he-error-icon" aria-hidden="true">
            <circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" />
          </svg>
          <p>{strings.notFound}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="he-state" data-tone={tone} style={{ backgroundColor: bg }} role="status">
        <span className="he-spinner" aria-hidden="true" />
        {strings.loadingPlayer}
      </div>
    );
  }

  return (
    <div className="he-frame" style={{ backgroundColor: bg }}>
      <Player
        url={data.manifestUrl}
        thumbnailVttUrl={data.thumbnailVttUrl}
        poster={data.thumbnailUrl ?? undefined}
        accentColor={accentColor}
        title={params.title}
        assetId={data.assetId}
        playbackId={playbackId}
        playerType="embed"
        owner={params.owner}
        subtitlesUrl={data.ai?.subtitlesUrl ?? undefined}
        chapters={chapters}
        fill
        backgroundColor={bg}
        autoplay={params.autoplay}
        muted={params.muted}
        loop={params.loop}
        startTime={params.startTime}
        defaultCaptions={false}
        forceCaptions={params.cc}
      />
    </div>
  );
}
