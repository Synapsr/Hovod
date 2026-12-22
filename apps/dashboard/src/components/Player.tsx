import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
// The light build: Hovod's renditions carry muxed audio and the captions come
// from a WebVTT <track>, so alternate audio, HLS subtitles and DRM are unused.
import Hls from 'hls.js/light';
import type { ThumbnailCue } from '../lib/types.js';
import { formatTime, parseThumbnailVtt } from '../lib/helpers.js';
import { PlayerAnalytics } from '../lib/analytics.js';
import { levelQuality, qualityOptions, readLevels, type PlayerLevel } from './watch/player/levels.js';
import { rememberBandwidth, startLevelConfig } from './watch/player/start-level.js';
import { playerAccent } from '../lib/accent.js';
import { usePlayerStrings } from './watch/player-strings.js';
import { Scrubber, type ScrubberChapter, type ScrubberMarker } from './watch/player/Scrubber.js';
import { PlayerMenu, type PlayerMenuItem } from './watch/player/PlayerMenu.js';
import {
  AlertIcon, CaptionsIcon, FullscreenIcon, PauseIcon, PipIcon, PlayIcon, ReplayIcon, SettingsIcon, VolumeIcon,
} from './watch/player/icons.js';

/** A comment shown as a mark above the seek bar (watch page). */
export type CommentMarker = ScrubberMarker;
export type PlayerChapter = ScrubberChapter;

interface PlayerProps {
  url: string;
  thumbnailVttUrl?: string;
  poster?: string;
  accentColor?: string;
  title?: string;
  /** Unused since analytics resolve the asset server-side from `playbackId`; kept for callers. */
  assetId?: string;
  playbackId?: string;
  playerType?: 'embed' | 'dashboard' | 'watch';
  /** The viewer can edit this asset (owner preview): analytics events are flagged and never counted. */
  owner?: boolean;
  subtitlesUrl?: string;
  externalVideoRef?: React.RefObject<HTMLVideoElement | null>;
  commentMarkers?: CommentMarker[];
  /** Chapters split the seek bar into segments and name the part under the pointer. */
  chapters?: PlayerChapter[];
  logoUrl?: string;
  /** Aspect ratio hint (width / height) used before the media metadata is known. Defaults to 16/9. */
  aspectRatio?: number;
  /** Fill the parent box (100% x 100%) instead of sizing from the aspect ratio. Used by the embed. */
  fill?: boolean;
  /** Letterbox / background color of the player box. Defaults to black. */
  backgroundColor?: string;
  /**
   * Cap the height of the aspect-ratio box (e.g. `80vh`). The box then narrows
   * to keep the video's own ratio, so a portrait video stays portrait.
   */
  maxHeight?: string;
  /** Rounded corners (the watch page); the embed fills its frame edge to edge. */
  rounded?: boolean;
  /** Attempt to start playback immediately (falls back to muted autoplay when blocked). */
  autoplay?: boolean;
  /** Start muted. */
  muted?: boolean;
  /** Loop playback. */
  loop?: boolean;
  /** Start position in seconds. */
  startTime?: number;
  /** Captions state before any user preference is applied. Defaults to on when subtitles exist. */
  defaultCaptions?: boolean;
  /** Force captions on at start (e.g. `?cc=1`), overriding a remembered preference. */
  forceCaptions?: boolean;
}

const CAPTIONS_PREF_KEY = 'hovod-captions';
const DEFAULT_RATIO = 16 / 9;
const NETWORK_RETRY_MAX = 3;
const MEDIA_RETRY_MAX = 2;
const HIDE_DELAY = 3000;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

const HLS_CONFIG = {
  enableWorker: true,
  lowLatencyMode: false,
  backBufferLength: 60,
  maxBufferLength: 30,
  maxMaxBufferLength: 120,
  fragLoadingMaxRetry: 6,
  manifestLoadingMaxRetry: 4,
  levelLoadingMaxRetry: 4,
};

type MenuName = 'speed' | 'quality' | 'settings' | 'settings-speed' | 'settings-quality';

function readCaptionsPref(): boolean | null {
  try {
    const v = sessionStorage.getItem(CAPTIONS_PREF_KEY);
    return v === '1' ? true : v === '0' ? false : null;
  } catch {
    return null;
  }
}

function writeCaptionsPref(on: boolean) {
  try {
    sessionStorage.setItem(CAPTIONS_PREF_KEY, on ? '1' : '0');
  } catch {
    // Storage unavailable (private mode, opaque origin) — preference is session-only
  }
}

/** Plain-text lines of the currently active cues (VTT markup stripped, no HTML injection). */
function readActiveCues(track: TextTrack): string[] {
  const out: string[] = [];
  const cues = track.activeCues;
  if (!cues) return out;
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i] as VTTCue;
    const text = (cue.text || '').replace(/<[^>]*>/g, '').trim();
    if (text) out.push(text);
  }
  return out;
}

function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
}

/** "1.5×" with the page language's decimal mark. */
function formatRate(rate: number): string {
  let text = String(rate);
  try {
    text = new Intl.NumberFormat(document.documentElement.lang || undefined, { maximumFractionDigits: 2 }).format(rate);
  } catch { /* unknown language tag */ }
  return `${text}×`;
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};
type IOSVideoElement = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitSupportsFullscreen?: boolean;
};

function fullscreenElement(): Element | null {
  const d = document as FullscreenDocument;
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

function pipSupported(): boolean {
  return typeof document !== 'undefined' && document.pictureInPictureEnabled === true;
}

export function Player({
  url, thumbnailVttUrl, poster, accentColor, title, playbackId, playerType, owner, subtitlesUrl,
  externalVideoRef, commentMarkers, chapters, logoUrl, aspectRatio, fill, backgroundColor, maxHeight, rounded,
  autoplay, muted: mutedProp, loop, startTime, defaultCaptions, forceCaptions,
}: PlayerProps) {
  const s = usePlayerStrings();
  const accent = playerAccent(accentColor);
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);

  // Sync external ref with internal ref
  const setVideoRef = useCallback((el: HTMLVideoElement | null) => {
    (videoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
    if (externalVideoRef) {
      (externalVideoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
    }
  }, [externalVideoRef]);
  const hideTimerRef = useRef<number>(0);
  const suppressClickRef = useRef(false);
  const lastPointerTypeRef = useRef<string>('mouse');

  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [ready, setReady] = useState(false);
  const [captionsOn, setCaptionsOn] = useState<boolean>(() => {
    if (forceCaptions) return true;
    const pref = readCaptionsPref();
    if (pref !== null) return pref;
    return defaultCaptions ?? true;
  });
  const [activeCues, setActiveCues] = useState<string[]>([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [muted, setMuted] = useState(!!mutedProp);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pip, setPip] = useState(false);
  const [canPip] = useState(pipSupported);
  const [showControls, setShowControls] = useState(true);
  /** A control inside the player has keyboard focus: the bar stays visible. */
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [menu, setMenu] = useState<MenuName | null>(null);
  const [levels, setLevels] = useState<PlayerLevel[]>([]);
  const [currentLevel, setCurrentLevel] = useState(-1);
  const [pendingLevel, setPendingLevel] = useState<number | null>(null);
  /** The level on screen, chosen by the viewer or not. */
  const [playingLevel, setPlayingLevel] = useState(-1);
  const [thumbnails, setThumbnails] = useState<ThumbnailCue[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [mediaRatio, setMediaRatio] = useState<number | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);

  // Reset playback UI state when the source changes (SPA navigation between videos
  // reuses this Player instance, so the poster/end-screen must reset for the new video)
  useEffect(() => {
    setStarted(false);
    setEnded(false);
    setPlaying(false);
    setReady(false);
    setError(null);
    setRecovering(false);
    setLevels([]);
    setCurrentLevel(-1);
    setPendingLevel(null);
    setPlayingLevel(-1);
    setMediaRatio(null);
    setCurrentTime(0);
    setBuffered(0);
    setMenu(null);
  }, [url]);

  // Apply initial muted state through the DOM (React does not reliably reflect the `muted` prop as an attribute)
  useEffect(() => {
    const el = videoRef.current;
    if (el && mutedProp) el.muted = true;
  }, [mutedProp]);

  // Initialize HLS (re-runs when the url changes or the user hits Retry)
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !url) return;

    let retryTimer = 0;
    let cancelled = false;

    const attemptAutoplay = () => {
      if (!autoplay || cancelled) return;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (cancelled) return;
          // Autoplay with sound was blocked — retry muted
          el.muted = true;
          setMuted(true);
          el.play().catch(() => {});
        });
      }
    };

    // Prefer hls.js wherever MSE is available (quality menu, error recovery, consistent UX);
    // fall back to native HLS only where it is not (iPhone Safari). Recent Chrome versions answer
    // "maybe" to canPlayType(vnd.apple.mpegurl), so native support must not be checked first.
    if (!Hls.isSupported()) {
      if (!el.canPlayType('application/vnd.apple.mpegurl')) {
        setError(s.cannotLoad);
        return;
      }
      const onLoadedMetadata = () => {
        setReady(true);
        if (startTime && startTime > 0 && startTime < el.duration) el.currentTime = startTime;
        attemptAutoplay();
      };
      const onError = () => setError(s.cannotLoad);
      el.addEventListener('loadedmetadata', onLoadedMetadata);
      el.addEventListener('error', onError);
      el.src = url;
      return () => {
        cancelled = true;
        el.removeEventListener('loadedmetadata', onLoadedMetadata);
        el.removeEventListener('error', onError);
        el.removeAttribute('src');
        el.load();
      };
    }

    const hls = new Hls({
      ...HLS_CONFIG,
      ...startLevelConfig(),
      ...(startTime && startTime > 0 ? { startPosition: startTime } : {}),
    });
    hlsRef.current = hls;
    let networkRetries = 0;
    let mediaRetries = 0;
    let fragmentsLoaded = 0;

    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      setLevels(readLevels(hls.levels));
      setCurrentLevel(-1);
      setPlayingLevel(-1);
      setReady(true);
      attemptAutoplay();
    });

    hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
      setPlayingLevel(data.level);
      setCurrentLevel(hls.autoLevelEnabled ? -1 : data.level);
      setPendingLevel(null);
    });

    // A successfully loaded fragment means we are past any transient network trouble
    hls.on(Hls.Events.FRAG_LOADED, () => {
      // From the second fragment on, the estimate is a real measurement: keep it for the next video.
      if (++fragmentsLoaded >= 2) rememberBandwidth(hls.bandwidthEstimate);
      networkRetries = 0;
      setRecovering(false);
      setError(null);
    });

    hls.on(Hls.Events.ERROR, (_, data) => {
      if (!data.fatal) return;

      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < NETWORK_RETRY_MAX) {
        const delay = 1000 * 2 ** networkRetries;
        networkRetries++;
        setRecovering(true);
        clearTimeout(retryTimer);
        // startLoad() resumes level/fragment loading; a manifest that never loaded must be re-requested
        const manifestFailed =
          data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR ||
          data.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT ||
          data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR;
        retryTimer = window.setTimeout(() => {
          if (cancelled) return;
          if (manifestFailed) hls.loadSource(url);
          else hls.startLoad();
        }, delay);
        return;
      }

      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < MEDIA_RETRY_MAX) {
        mediaRetries++;
        setRecovering(true);
        if (mediaRetries === MEDIA_RETRY_MAX) hls.swapAudioCodec();
        hls.recoverMediaError();
        return;
      }

      // Unrecoverable: tear down and let the user retry
      hls.destroy();
      if (hlsRef.current === hls) hlsRef.current = null;
      setRecovering(false);
      setError(s.cannotLoad);
    });

    hls.loadSource(url);
    hls.attachMedia(el);

    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      hls.destroy();
      if (hlsRef.current === hls) hlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, retryKey]);

  // Load thumbnails VTT
  useEffect(() => {
    if (!thumbnailVttUrl) return;
    let alive = true;
    fetch(thumbnailVttUrl)
      .then(r => { if (r.ok) return r.text(); throw new Error('not found'); })
      .then(text => { if (alive) setThumbnails(parseThumbnailVtt(text, thumbnailVttUrl)); })
      .catch(() => {});
    return () => { alive = false; };
  }, [thumbnailVttUrl]);

  // Video event listeners
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    const onTimeUpdate = () => {
      setCurrentTime(el.currentTime);
      if (el.buffered.length > 0) {
        setBuffered(el.buffered.end(el.buffered.length - 1));
      }
    };
    const onDurationChange = () => setDuration(el.duration);
    const onLoadedMetadata = () => {
      if (el.videoWidth > 0 && el.videoHeight > 0) setMediaRatio(el.videoWidth / el.videoHeight);
    };
    const onPlay = () => { setPlaying(true); setStarted(true); setEnded(false); };
    const onPause = () => setPlaying(false);
    const onEnded = () => setEnded(true);
    // Clear the end state when the user scrubs back into the video
    const onSeeking = () => {
      setCurrentTime(el.currentTime);
      if (el.currentTime < el.duration - 0.2) setEnded(false);
    };
    const onVolumeChange = () => { setMuted(el.muted); setVolume(el.volume); };
    const onRateChange = () => setRate(el.playbackRate);
    const onEnterPip = () => setPip(true);
    const onLeavePip = () => setPip(false);

    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('durationchange', onDurationChange);
    el.addEventListener('loadedmetadata', onLoadedMetadata);
    el.addEventListener('resize', onLoadedMetadata);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onEnded);
    el.addEventListener('seeking', onSeeking);
    el.addEventListener('volumechange', onVolumeChange);
    el.addEventListener('ratechange', onRateChange);
    el.addEventListener('enterpictureinpicture', onEnterPip);
    el.addEventListener('leavepictureinpicture', onLeavePip);

    return () => {
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('durationchange', onDurationChange);
      el.removeEventListener('loadedmetadata', onLoadedMetadata);
      el.removeEventListener('resize', onLoadedMetadata);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('seeking', onSeeking);
      el.removeEventListener('volumechange', onVolumeChange);
      el.removeEventListener('ratechange', onRateChange);
      el.removeEventListener('enterpictureinpicture', onEnterPip);
      el.removeEventListener('leavepictureinpicture', onLeavePip);
    };
  }, []);

  // Auto-hide controls while playing; never while a menu is open or the bar is dragged
  const resetHideTimer = useCallback(() => {
    setShowControls(true);
    clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setShowControls(false), HIDE_DELAY);
  }, []);

  useEffect(() => {
    if (!playing || menu || scrubbing) {
      setShowControls(true);
      clearTimeout(hideTimerRef.current);
    } else {
      resetHideTimer();
    }
    return () => clearTimeout(hideTimerRef.current);
  }, [playing, menu, scrubbing, resetHideTimer]);

  // Fullscreen events (standard + WebKit prefixed + iOS native video fullscreen)
  useEffect(() => {
    const el = videoRef.current;
    const onChange = () => setIsFullscreen(!!fullscreenElement());
    const onIosBegin = () => {
      setIsFullscreen(true);
      // The native iOS player renders its own captions — hand the track over while it is up
      const track = el?.textTracks[0];
      if (track) track.mode = captionsOn ? 'showing' : 'hidden';
    };
    const onIosEnd = () => {
      setIsFullscreen(false);
      const track = el?.textTracks[0];
      if (track) track.mode = 'hidden';
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    el?.addEventListener('webkitbeginfullscreen', onIosBegin);
    el?.addEventListener('webkitendfullscreen', onIosEnd);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
      el?.removeEventListener('webkitbeginfullscreen', onIosBegin);
      el?.removeEventListener('webkitendfullscreen', onIosEnd);
    };
  }, [captionsOn]);

  // Subtitles: keep the <track> hidden (no native rendering) and mirror its active cues into our overlay
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !subtitlesUrl) {
      setActiveCues([]);
      return;
    }
    const list = el.textTracks;
    const cleanups: Array<() => void> = [];

    const attach = (track: TextTrack) => {
      track.mode = 'hidden';
      const onCueChange = () => setActiveCues(readActiveCues(track));
      track.addEventListener('cuechange', onCueChange);
      cleanups.push(() => track.removeEventListener('cuechange', onCueChange));
      onCueChange();
    };

    for (let i = 0; i < list.length; i++) attach(list[i]);
    const onAddTrack = (e: TrackEvent) => { if (e.track) attach(e.track); };
    list.addEventListener('addtrack', onAddTrack);

    return () => {
      list.removeEventListener('addtrack', onAddTrack);
      for (const c of cleanups) c();
      setActiveCues([]);
    };
  }, [subtitlesUrl]);

  // Menus: close on a press outside the menu and its trigger
  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || menuTriggerRef.current?.contains(target)) return;
      setMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [menu]);

  // Analytics tracking — re-wired whenever the hls.js instance is rebuilt (url / retry) so the
  // listeners always target the live instance and are removed with it.
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !playbackId) return;

    const analytics = new PlayerAnalytics({
      playbackId,
      playerType: playerType || 'dashboard',
      owner: owner === true,
    });

    const getQualityHeight = () => {
      const hls = hlsRef.current;
      if (!hls) return undefined;
      const level = hls.currentLevel >= 0 ? hls.currentLevel : hls.loadLevel;
      const playing = level >= 0 ? hls.levels[level] : undefined;
      return playing ? levelQuality(playing) : undefined;
    };

    const cleanupVideo = analytics.attachToVideo(el, getQualityHeight);

    const hls = hlsRef.current;
    const onLevelSwitched = (_: string, data: { level: number }) => {
      const level = hls?.levels[data.level];
      const quality = level ? levelQuality(level) : 0;
      if (quality) analytics.trackQualityChange(quality, el);
    };
    const onHlsError = (_: string, data: { fatal: boolean; details: string }) => {
      if (data.fatal) analytics.trackError(data.details, el);
    };
    if (hls) {
      hls.on(Hls.Events.LEVEL_SWITCHED, onLevelSwitched);
      hls.on(Hls.Events.ERROR, onHlsError);
    }

    return () => {
      if (hls) {
        hls.off(Hls.Events.LEVEL_SWITCHED, onLevelSwitched);
        hls.off(Hls.Events.ERROR, onHlsError);
      }
      cleanupVideo();
    };
  }, [playbackId, playerType, owner, url, retryKey]);

  /* ─── Actions ─────────────────────────────────────────── */

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, []);

  const replay = () => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = 0;
    setEnded(false);
    void el.play();
  };

  const seekTo = useCallback((time: number) => {
    const el = videoRef.current;
    if (!el || !isFinite(el.duration)) return;
    el.currentTime = Math.max(0, Math.min(el.duration, time));
    setCurrentTime(el.currentTime);
  }, []);

  const seekBy = useCallback((delta: number) => {
    const el = videoRef.current;
    if (!el || !isFinite(el.duration)) return;
    el.currentTime = Math.max(0, Math.min(el.duration, el.currentTime + delta));
    setCurrentTime(el.currentTime);
  }, []);

  const changeVolume = useCallback((delta: number) => {
    const el = videoRef.current;
    if (!el) return;
    const next = Math.max(0, Math.min(1, (el.muted ? 0 : el.volume) + delta));
    el.volume = next;
    el.muted = next === 0;
  }, []);

  const setVolumeTo = (value: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = value;
    el.muted = value === 0;
  };

  const switchQuality = (level: number) => {
    const hls = hlsRef.current;
    if (hls) {
      setPendingLevel(level);
      hls.currentLevel = level;
      if (level === -1) setCurrentLevel(-1);
    }
  };

  const switchRate = (value: number) => {
    const el = videoRef.current;
    if (el) el.playbackRate = value;
  };

  const toggleFullscreen = useCallback(() => {
    const container = containerRef.current as FullscreenElement | null;
    const video = videoRef.current as IOSVideoElement | null;
    if (!container) return;

    if (fullscreenElement()) {
      const d = document as FullscreenDocument;
      if (d.exitFullscreen) void d.exitFullscreen().catch(() => {});
      else d.webkitExitFullscreen?.();
      return;
    }

    const enterNative = () => {
      // iPhone Safari: elements cannot go fullscreen, only the <video> itself can
      if (video?.webkitEnterFullscreen) {
        try { video.webkitEnterFullscreen(); } catch { /* not allowed */ }
      }
    };

    if (container.requestFullscreen) {
      container.requestFullscreen().catch(enterNative);
    } else if (container.webkitRequestFullscreen) {
      try { container.webkitRequestFullscreen(); } catch { enterNative(); }
    } else {
      enterNative();
    }
  }, []);

  const togglePip = () => {
    const el = videoRef.current;
    if (!el) return;
    if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => {});
    else void el.requestPictureInPicture().catch(() => {});
  };

  const toggleMute = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.muted || el.volume === 0) {
      el.muted = false;
      if (el.volume === 0) el.volume = 0.5;
    } else {
      el.muted = true;
    }
  }, []);

  const toggleCaptions = useCallback(() => {
    setCaptionsOn((on) => {
      const next = !on;
      writeCaptionsPref(next);
      return next;
    });
  }, []);

  const retry = () => {
    setError(null);
    setRecovering(false);
    setRetryKey((k) => k + 1);
  };

  const openMenu = (name: MenuName, trigger: HTMLButtonElement) => {
    menuTriggerRef.current = trigger;
    setMenu((m) => (m === name || (m?.startsWith('settings') && name === 'settings') ? null : name));
  };

  const closeMenu = (restoreFocus: boolean) => {
    setMenu(null);
    if (restoreFocus) menuTriggerRef.current?.focus();
  };

  /* ─── Touch: first tap reveals the controls, second tap toggles play ── */

  const onSurfaceTouchStart = () => {
    // A new tap starts clean — a previous suppressed tap that never produced a click must not leak
    suppressClickRef.current = false;
  };

  const onSurfaceTouchEnd = () => {
    if (!isTouchDevice()) return;
    const controlsHidden = playing && !showControls;
    if (controlsHidden) {
      // Reveal the controls only; the synthesized click that follows this tap is swallowed
      suppressClickRef.current = true;
    }
    resetHideTimer();
  };

  const onSurfaceClick = () => {
    if (menu) {
      setMenu(null);
      return;
    }
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    togglePlay();
  };

  const onSurfaceDoubleClick = () => {
    // Double-tap on touch is already "reveal + toggle"; only a mouse double-click goes fullscreen
    if (lastPointerTypeRef.current === 'touch') return;
    toggleFullscreen();
  };

  /* ─── Keyboard shortcuts on the focused player (docs/api-reference.md) ── */

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const tag = target.tagName;
    // Native buttons and inputs handle their own activation keys; sliders their arrows
    if ((tag === 'BUTTON' || tag === 'INPUT') && (e.key === ' ' || e.key === 'Enter')) return;
    if (target.getAttribute('role') === 'slider' || (tag === 'INPUT' && (target as HTMLInputElement).type === 'range')) {
      if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key.startsWith('Page')) return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    let handled = true;
    switch (e.key) {
      case ' ':
      case 'k':
      case 'K':
        togglePlay();
        break;
      case 'ArrowLeft':
        seekBy(-5);
        break;
      case 'ArrowRight':
        seekBy(5);
        break;
      case 'j':
      case 'J':
        seekBy(-10);
        break;
      case 'l':
      case 'L':
        seekBy(10);
        break;
      case 'ArrowUp':
        changeVolume(0.1);
        break;
      case 'ArrowDown':
        changeVolume(-0.1);
        break;
      case 'm':
      case 'M':
        toggleMute();
        break;
      case 'f':
      case 'F':
        toggleFullscreen();
        break;
      case 'c':
      case 'C':
        if (subtitlesUrl) toggleCaptions();
        break;
      default:
        if (e.key >= '0' && e.key <= '9' && duration > 0) {
          seekTo((Number(e.key) / 10) * duration);
        } else {
          handled = false;
        }
    }
    if (handled) {
      e.preventDefault();
      resetHideTimer();
    }
  };

  /* ─── Derived state ────────────────────────────────────── */

  const controlsVisible = showControls || !playing || menu !== null || scrubbing || keyboardFocus;
  const ratio = mediaRatio ?? aspectRatio ?? DEFAULT_RATIO;
  const bg = backgroundColor || '#000';

  const qualities = useMemo(() => qualityOptions(levels, playingLevel), [levels, playingLevel]);
  const qualityOf = (index: number) => levels.find(l => l.index === index)?.quality;
  const selectedLevel = pendingLevel !== null ? pendingLevel : currentLevel;
  const autoQuality = qualityOf(playingLevel);
  const shownQuality = selectedLevel === -1 ? autoQuality : qualityOf(selectedLevel);
  const qualityShort = shownQuality ? `${shownQuality}p` : s.auto;
  const qualityLong = selectedLevel === -1
    ? `${s.auto}${autoQuality ? ` (${autoQuality}p)` : ''}`
    : `${shownQuality ?? '?'}p`;
  const hasQuality = qualities.length > 1;

  const volumeLevel: 'muted' | 'low' | 'high' = muted || volume === 0 ? 'muted' : volume < 0.5 ? 'low' : 'high';
  const showCaptions = captionsOn && activeCues.length > 0 && !error;

  const speedItems = (after?: () => void): PlayerMenuItem[] => SPEEDS.map((value) => ({
    key: String(value),
    label: value === 1 ? `${formatRate(1)} · ${s.normalSpeed}` : formatRate(value),
    checked: rate === value,
    onSelect: () => { switchRate(value); after?.(); },
  }));
  const qualityItems = (after?: () => void): PlayerMenuItem[] => [
    { key: 'auto', label: selectedLevel === -1 ? qualityLong : s.auto, checked: selectedLevel === -1, onSelect: () => { switchQuality(-1); after?.(); } },
    ...qualities.map((l) => ({
      key: String(l.index),
      label: `${l.quality}p`,
      checked: selectedLevel === l.index,
      onSelect: () => { switchQuality(l.index); after?.(); },
    })),
  ];
  const settingsItems: PlayerMenuItem[] = [
    { key: 'speed', label: s.speedShort, detail: formatRate(rate), submenu: true, onSelect: () => setMenu('settings-speed') },
    ...(hasQuality ? [{ key: 'quality', label: s.quality, detail: qualityLong, submenu: true, onSelect: () => setMenu('settings-quality') }] : []),
    ...(canPip ? [{ key: 'pip', label: pip ? s.exitPictureInPicture : s.pictureInPicture, onSelect: () => { togglePip(); closeMenu(true); } }] : []),
  ];

  const boxStyle: CSSProperties = fill
    ? { backgroundColor: bg }
    : {
        backgroundColor: bg,
        aspectRatio: String(ratio),
        // A height cap narrows the box instead of letterboxing it: a portrait video stays portrait.
        ...(maxHeight ? { width: `min(100%, calc(${maxHeight} * ${ratio}))`, marginInline: 'auto' } : {}),
      };

  return (
    <div
      ref={containerRef}
      className={`hovod-player${fill ? ' hp-fill' : ''}${rounded ? ' hp-rounded' : ''}`}
      style={{ ...boxStyle, ['--hp-accent' as string]: accent }}
      role="region"
      aria-label={s.videoPlayer}
      tabIndex={0}
      data-controls={controlsVisible ? 'visible' : 'hidden'}
      onKeyDown={onKeyDown}
      onMouseMove={resetHideTimer}
      onFocusCapture={(e) => {
        resetHideTimer();
        setKeyboardFocus(e.target !== e.currentTarget && matchesFocusVisible(e.target));
      }}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setKeyboardFocus(false);
      }}
    >
      <video
        ref={setVideoRef}
        className="hp-video"
        playsInline
        preload="metadata"
        crossOrigin="anonymous"
        poster={poster}
        loop={loop}
        onPointerDown={(e) => { lastPointerTypeRef.current = e.pointerType; }}
        onClick={onSurfaceClick}
        onTouchStart={onSurfaceTouchStart}
        onTouchEnd={onSurfaceTouchEnd}
        onDoubleClick={onSurfaceDoubleClick}
      >
        {subtitlesUrl && (
          <track kind="subtitles" src={subtitlesUrl} label={s.subtitles} />
        )}
      </video>

      {/* Poster overlay — fades out when playback starts and back in when the video ends.
          object-cover fills the frame at any embed size without black bars. */}
      {poster && (
        <div className="hp-poster" style={{ backgroundColor: bg }} data-hidden={started && !ended ? '' : undefined} data-ended={ended ? '' : undefined} aria-hidden="true">
          <img src={poster} alt="" />
        </div>
      )}

      {/* End screen — return to the poster with a replay button */}
      {ended && (
        <div className="hp-center">
          <button type="button" onClick={replay} className="hp-big-button hp-interactive" aria-label={s.replay}>
            <ReplayIcon />
          </button>
        </div>
      )}

      {/* Title overlay (embed `title` parameter) */}
      {title && (
        <div className="hp-title" aria-hidden={!controlsVisible}>
          <span>{title}</span>
        </div>
      )}

      {/* Play affordance before the first play (the control bar takes over once playback started) */}
      {!started && !ended && !error && (ready || duration > 0) && (
        <div className="hp-center" aria-hidden="true">
          <span className="hp-big-button"><PlayIcon size={28} /></span>
        </div>
      )}

      {/* Logo watermark — visible when paused, fades out on play */}
      {logoUrl && (
        <div className="hp-logo" data-hidden={playing ? '' : undefined} aria-hidden="true">
          <img src={logoUrl} alt="" />
        </div>
      )}

      {/* Subtitle overlay — custom rendering sized with container queries (see player.css) */}
      {subtitlesUrl && (
        <div className="hovod-subtitles" aria-live="polite">
          {showCaptions && (
            <div className="hovod-subtitles-box">
              {activeCues.map((line, i) => (
                <span key={i}>{line}</span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reconnecting indicator (non-blocking) */}
      {recovering && !error && (
        <div className="hp-status" role="status">
          <span className="hp-spinner" aria-hidden="true" />
          {s.reconnecting}
        </div>
      )}

      {/* Error overlay with retry */}
      {error && (
        <div className="hp-error" role="alert">
          <div>
            <span className="hp-error-icon"><AlertIcon /></span>
            <p>{error}</p>
            <button type="button" onClick={retry} className="hp-error-retry">
              {s.retry}
            </button>
          </div>
        </div>
      )}

      {/* Controls */}
      <div
        className="hp-controls"
        onClick={(e) => e.stopPropagation()}
        onTouchEnd={(e) => { e.stopPropagation(); resetHideTimer(); }}
      >
        <Scrubber
          duration={duration}
          currentTime={currentTime}
          buffered={buffered}
          accent={accent}
          chapters={chapters}
          markers={commentMarkers}
          thumbnails={thumbnails}
          onSeek={seekTo}
          onSeekBy={seekBy}
          onScrubbingChange={setScrubbing}
          onActivity={resetHideTimer}
        />

        <div className="hp-bar">
          <button type="button" onClick={togglePlay} className="hp-btn" aria-label={playing ? s.pause : s.play}>
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>

          <div className="hp-volume">
            <button type="button" onClick={toggleMute} className="hp-btn" aria-label={volumeLevel === 'muted' ? s.unmute : s.mute}>
              <VolumeIcon level={volumeLevel} />
            </button>
            <input
              type="range"
              className="hp-volume-slider"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label={s.volume}
              aria-valuetext={`${Math.round((muted ? 0 : volume) * 100)} %`}
              style={{ ['--hp-volume' as string]: `${(muted ? 0 : volume) * 100}%` }}
              onChange={(e) => setVolumeTo(Number(e.target.value))}
            />
          </div>

          <span className="hp-time">
            {formatTime(currentTime)}
            <span className="hp-time-total"> / {formatTime(duration)}</span>
          </span>

          <span className="hp-spacer" />

          <button
            type="button"
            className="hp-btn hp-text hp-wide"
            aria-label={`${s.speed}: ${formatRate(rate)}`}
            aria-haspopup="menu"
            aria-expanded={menu === 'speed'}
            aria-controls={menu === 'speed' ? menuId : undefined}
            onClick={(e) => openMenu('speed', e.currentTarget)}
          >
            {formatRate(rate)}
          </button>

          {subtitlesUrl && (
            <button
              type="button"
              onClick={toggleCaptions}
              className="hp-btn"
              data-off={captionsOn ? undefined : ''}
              aria-label={captionsOn ? s.disableSubtitles : s.enableSubtitles}
              aria-pressed={captionsOn}
            >
              <CaptionsIcon off={!captionsOn} />
            </button>
          )}

          {hasQuality && (
            <button
              type="button"
              className="hp-btn hp-wide"
              aria-label={`${s.videoQuality}: ${qualityLong}`}
              aria-haspopup="menu"
              aria-expanded={menu === 'quality'}
              aria-controls={menu === 'quality' ? menuId : undefined}
              onClick={(e) => openMenu('quality', e.currentTarget)}
            >
              <span className="hp-quality" data-pending={pendingLevel !== null ? '' : undefined}>{qualityShort}</span>
            </button>
          )}

          {canPip && (
            <button type="button" onClick={togglePip} className="hp-btn hp-wide" aria-label={pip ? s.exitPictureInPicture : s.pictureInPicture} aria-pressed={pip}>
              <PipIcon exit={pip} />
            </button>
          )}

          <button
            type="button"
            className="hp-btn hp-narrow"
            aria-label={s.settings}
            aria-haspopup="menu"
            aria-expanded={menu?.startsWith('settings') ?? false}
            aria-controls={menu?.startsWith('settings') ? menuId : undefined}
            onClick={(e) => openMenu('settings', e.currentTarget)}
          >
            <SettingsIcon />
          </button>

          <button type="button" onClick={toggleFullscreen} className="hp-btn" aria-label={isFullscreen ? s.exitFullscreen : s.fullscreen}>
            <FullscreenIcon exit={isFullscreen} />
          </button>
        </div>

        {menu && (
          <div ref={menuRef} className="hp-menu-anchor">
            {menu === 'speed' && <PlayerMenu id={menuId} label={s.speed} items={speedItems(() => closeMenu(true))} onClose={closeMenu} />}
            {menu === 'quality' && <PlayerMenu id={menuId} label={s.videoQuality} items={qualityItems(() => closeMenu(true))} onClose={closeMenu} />}
            {menu === 'settings' && <PlayerMenu id={menuId} label={s.settings} items={settingsItems} onClose={closeMenu} />}
            {menu === 'settings-speed' && (
              <PlayerMenu id={menuId} label={s.speed} backLabel={s.speedShort} items={speedItems(() => setMenu('settings'))} onBack={() => setMenu('settings')} onClose={closeMenu} />
            )}
            {menu === 'settings-quality' && (
              <PlayerMenu id={menuId} label={s.videoQuality} backLabel={s.quality} items={qualityItems(() => setMenu('settings'))} onBack={() => setMenu('settings')} onClose={closeMenu} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** `:focus-visible` (keyboard focus), false where the selector is unsupported. */
function matchesFocusVisible(target: EventTarget): boolean {
  try {
    return target instanceof Element && target.matches(':focus-visible');
  } catch {
    return false;
  }
}
