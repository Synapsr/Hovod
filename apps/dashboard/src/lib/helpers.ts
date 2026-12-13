import type { ThumbnailCue } from './types.js';

export function formatDuration(sec: number | null): string {
  if (!sec) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Player clock: `m:ss`, or `h:mm:ss` once the value reaches one hour. */
export function formatTime(s: number): string {
  if (!isFinite(s) || s < 0) return '0:00';
  const total = Math.floor(s);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const ss = sec.toString().padStart(2, '0');
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}

function parseVttTimestamp(ts: string): number {
  const parts = ts.split(':');
  if (parts.length === 3) {
    const [h, m, s] = parts;
    return parseInt(h) * 3600 + parseInt(m) * 60 + parseFloat(s);
  }
  const [m, s] = parts;
  return parseInt(m) * 60 + parseFloat(s);
}

export function parseThumbnailVtt(text: string, baseUrl: string): ThumbnailCue[] {
  const base = baseUrl.substring(0, baseUrl.lastIndexOf('/') + 1);
  const cues: ThumbnailCue[] = [];
  const blocks = text.trim().split('\n\n');
  for (const block of blocks) {
    const lines = block.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('-->')) {
        const [startStr, endStr] = lines[i].split('-->').map(s => s.trim());
        const ref = lines[i + 1]?.trim();
        if (ref && ref.includes('#xywh=')) {
          const [file, frag] = ref.split('#xywh=');
          const [x, y, w, h] = frag.split(',').map(Number);
          cues.push({
            start: parseVttTimestamp(startStr),
            end: parseVttTimestamp(endStr),
            url: base + file,
            x, y, w, h,
          });
        }
        break;
      }
    }
  }
  return cues;
}

export function estimateRenditionSize(bitrateKbps: number, durationSec: number): number {
  return ((bitrateKbps + 128) * 1000 / 8) * durationSec;
}
