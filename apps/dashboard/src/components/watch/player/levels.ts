/**
 * The qualities of the player's menu. A video can be published in several
 * codecs: hls.js then lists every quality once per codec and stays within one
 * of them, so the menu shows each quality once, in the codec being played.
 */

export interface PlayerLevel {
  /** Position in `hls.levels`. */
  index: number;
  /** 1080 for "1080p", whatever the shape of the picture. */
  quality: number;
  bitrate: number;
  codecSet: string;
}

export interface HlsLevelLike {
  width: number;
  height: number;
  bitrate: number;
  codecSet: string;
  url: readonly string[] | string;
}

/** The rung named in `…/1080p/index.m3u8` or `…/1080p-av1-x/index.m3u8`; a foreign playlist only has its size. */
export function levelQuality(level: Pick<HlsLevelLike, 'width' | 'height' | 'url'>): number {
  const url = typeof level.url === 'string' ? level.url : level.url[0] ?? '';
  const rung = /\/(\d{3,4})p(?:-[^/]*)?\/[^/]*$/.exec(url.split(/[?#]/)[0]!);
  if (rung) return Number(rung[1]);
  return level.width > 0 && level.height > 0 ? Math.min(level.width, level.height) : level.height || 0;
}

export function readLevels(levels: readonly HlsLevelLike[]): PlayerLevel[] {
  return levels.map((level, index) => ({ index, quality: levelQuality(level), bitrate: level.bitrate, codecSet: level.codecSet }));
}

/** One entry per quality, highest first. Before anything plays (`playing` is -1), the lightest codec of each. */
export function qualityOptions(levels: readonly PlayerLevel[], playing: number): PlayerLevel[] {
  const codecSet = levels.find((l) => l.index === playing)?.codecSet;
  const byQuality = new Map<number, PlayerLevel>();
  for (const level of levels) {
    if (codecSet !== undefined && level.codecSet !== codecSet) continue;
    const kept = byQuality.get(level.quality);
    // Same codec twice at one quality: the better one. Different codecs: the smaller one.
    const better = !kept || (level.codecSet === kept.codecSet ? level.bitrate > kept.bitrate : level.bitrate < kept.bitrate);
    if (better) byQuality.set(level.quality, level);
  }
  return [...byQuality.values()].sort((a, b) => b.quality - a.quality);
}
