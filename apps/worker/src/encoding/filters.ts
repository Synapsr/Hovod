/**
 * The filter graph of an encoding pass: the source is decoded, deinterlaced,
 * converted from HDR and brought to a constant frame rate once, then split
 * between the outputs.
 */
import type { FfmpegCapabilities, SourceProbe } from '../ffmpeg.js';
import { fpsOf, type FrameRate } from './ladder.js';

/** HDR (PQ / HLG) → SDR BT.709 with zimg, for FFmpeg builds without `tonemapx`. */
const ZSCALE_TONEMAP = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p';

/** Same conversion, vectorised and in one step (about ten times faster). */
const tonemapx = (transfer: string) =>
  `format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=${transfer}:colorspace=bt2020nc,` +
  'tonemapx=tonemap=bt2390:desat=0:peak=100:t=bt709:m=bt709:p=bt709:r=tv:format=yuv420p';

/** Whether the HDR → SDR conversion applies to this source on this FFmpeg build. */
export function shouldToneMap(source: Pick<SourceProbe, 'isHdr'>, capabilities?: FfmpegCapabilities): boolean {
  return source.isHdr && !!capabilities?.hdrToneMapping;
}

const isRgb = (pixFmt: string | null) => /^(gbr|rgb|bgr|argb|abgr|0rgb|0bgr|pal8|x2rgb|x2bgr)/.test(pixFmt ?? '');

/** Values `setparams` accepts among those ffprobe reports; anything else is replaced by a guess. */
const MATRICES = new Set(['bt709', 'fcc', 'bt470bg', 'smpte170m', 'smpte240m', 'bt2020nc', 'bt2020c']);
const PRIMARIES = new Set(['bt709', 'bt470m', 'bt470bg', 'smpte170m', 'smpte240m', 'film', 'bt2020', 'smpte428', 'smpte431', 'smpte432']);
const TRANSFERS = new Set(['bt709', 'smpte170m', 'smpte240m', 'iec61966-2-1', 'iec61966-2-4', 'bt2020-10', 'bt2020-12', 'smpte2084', 'arib-std-b67']);

/** BT.709 for HD, BT.601 for SD: what players assume when a file does not say. */
const guessedMatrix = (source: Pick<SourceProbe, 'width' | 'height'>) =>
  Math.min(source.width, source.height) >= 720 || Math.max(source.width, source.height) >= 1280 ? 'bt709' : 'smpte170m';

const guessedPrimaries = (matrix: string) =>
  matrix.startsWith('bt2020') ? 'bt2020' : PRIMARIES.has(matrix) ? matrix : 'bt709';

const guessedTransfer = (matrix: string) => (matrix === 'bt709' || matrix.startsWith('bt2020') ? 'bt709' : 'smpte170m');

type ColorSource = Pick<SourceProbe, 'width' | 'height' | 'pixFmt' | 'colorSpace' | 'colorTransfer' | 'colorPrimaries'>;

/**
 * Color filters around the scaler. Every output carries explicit color tags:
 * without them a player guesses from the size of the picture, and the same
 * video changes color between its 480p and 720p versions.
 */
export function colorFilters(source: ColorSource): { before: string[]; scale: string; after: string[] } {
  const rgb = isRgb(source.pixFmt);
  const matrix = !rgb && MATRICES.has(source.colorSpace ?? '') ? source.colorSpace! : guessedMatrix(source);
  const primaries = PRIMARIES.has(source.colorPrimaries ?? '') ? source.colorPrimaries! : guessedPrimaries(matrix);
  const transfer = TRANSFERS.has(source.colorTransfer ?? '') ? source.colorTransfer! : guessedTransfer(matrix);
  return {
    // Tells the scaler what it reads: it then converts the range, never the matrix.
    before: rgb ? [] : [`setparams=colorspace=${matrix}`],
    scale: `${rgb ? `:out_color_matrix=${matrix}` : ''}:out_range=tv`,
    after: [`setparams=colorspace=${matrix}:color_primaries=${primaries}:color_trc=${transfer}:range=tv`],
  };
}

const fpsFilter = ({ num, den }: FrameRate) => `fps=${num}/${den}`;

export interface GraphOutput {
  width: number;
  height: number;
  frameRate: FrameRate;
  /** Extra filters that hand the frames to the encoder (upload to a graphics card). */
  encoderFilters: string[];
}

/** The scrubber preview, drawn from the frames of the smallest output. */
export interface GraphSprite {
  interval: number;
  cols: number;
  rows: number;
  thumbWidth: number;
  thumbHeight: number;
}

export interface FilterGraph {
  graph: string;
  /** Label of each output's video, in the order given. */
  videoLabels: string[];
  spriteLabel: string | null;
}

/** Filters applied once, before the split: deinterlacing, frame rate, largest size, HDR and color. */
export function sharedFilters(
  source: SourceProbe,
  capabilities: FfmpegCapabilities | undefined,
  size: { width: number; height: number },
  frameRate: FrameRate | null,
): string[] {
  const parts: string[] = [];
  if (source.interlaced) parts.push('bwdif=mode=send_frame:deint=interlaced');
  if (frameRate) parts.push(fpsFilter(frameRate));
  if (shouldToneMap(source, capabilities)) {
    parts.push(
      `scale=${size.width}:${size.height}`,
      capabilities!.tonemapx ? tonemapx(source.colorTransfer!) : ZSCALE_TONEMAP,
      'setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv',
    );
  } else {
    const color = colorFilters(source);
    parts.push(...color.before, `scale=${size.width}:${size.height}${color.scale}`, 'format=yuv420p', ...color.after);
  }
  // Dimensions already account for non-square pixels.
  parts.push('setsar=1');
  return parts;
}

/** The `-filter_complex` of a pass. Outputs smaller than the largest are each scaled from it. */
export function buildFilterGraph(
  source: SourceProbe,
  capabilities: FfmpegCapabilities | undefined,
  outputs: GraphOutput[],
  sprite: GraphSprite | null = null,
): FilterGraph {
  if (outputs.length === 0) throw new Error('A pass needs at least one output');
  const largest = outputs.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
  const smallest = outputs.reduce((a, b) => (b.width * b.height < a.width * a.height ? b : a));
  const fastest = outputs.reduce((a, b) => (fpsOf(b.frameRate) > fpsOf(a.frameRate) ? b : a)).frameRate;

  // Outputs that differ only by their codec share one scaled copy.
  const sizes = new Map<string, { output: GraphOutput; members: number[] }>();
  outputs.forEach((output, i) => {
    const key = `${output.width}x${output.height}@${output.frameRate.num}/${output.frameRate.den}`;
    const entry = sizes.get(key) ?? { output, members: [] };
    entry.members.push(i);
    sizes.set(key, entry);
  });

  const chains: string[] = [];
  const split = (from: string, to: string[]) =>
    chains.push(to.length === 1 ? `[${from}]null[${to[0]}]` : `[${from}]split=${to.length}${to.map((l) => `[${l}]`).join('')}`);

  chains.push(`[0:${source.videoStreamIndex}]${sharedFilters(source, capabilities, largest, fastest).join(',')}[src]`);
  const groups = [...sizes.values()];
  split('src', groups.map((_, g) => `in${g}`));

  const videoLabels: string[] = [];
  let spriteLabel: string | null = null;
  groups.forEach(({ output, members }, g) => {
    const filters: string[] = [];
    if (output.frameRate.num !== fastest.num || output.frameRate.den !== fastest.den) filters.push(fpsFilter(output.frameRate));
    if (output.width !== largest.width || output.height !== largest.height) filters.push(`scale=${output.width}:${output.height}`, 'setsar=1');
    chains.push(`[in${g}]${filters.length > 0 ? filters.join(',') : 'null'}[size${g}]`);

    const targets = members.map((i) => `raw${i}`);
    const withSprite = sprite !== null && output === smallest;
    split(`size${g}`, withSprite ? [...targets, 'preview'] : targets);
    if (withSprite) {
      const { interval, cols, rows, thumbWidth, thumbHeight } = sprite;
      chains.push(`[preview]fps=1/${interval},scale=${thumbWidth}:${thumbHeight},tile=${cols}x${rows}[sprite]`);
      spriteLabel = 'sprite';
    }
    for (const i of members) {
      chains.push(`[raw${i}]${outputs[i].encoderFilters.length > 0 ? outputs[i].encoderFilters.join(',') : 'null'}[v${i}]`);
      videoLabels[i] = `v${i}`;
    }
  });

  return { graph: chains.join(';'), videoLabels, spriteLabel };
}
