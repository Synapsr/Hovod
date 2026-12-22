/**
 * The encoding engine without FFmpeg: ladder, choice of the encoders, passes,
 * filter graph, playlists, and what happens when an encoder fails (with a
 * stand-in `ffmpeg` on the PATH). Real encodes run in the image's smoke test.
 */
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ENCODING_DEFAULTS, resolveEncoding } from '@hovod/db';
import { encodeRenditions, planOutputs } from '../dist/encoding/encode.js';
import { ENCODERS, encoderInputFilters, hardwareInputArgs, pickEncoder, svtParallelism } from '../dist/encoding/encoders.js';
import { buildFilterGraph, colorFilters } from '../dist/encoding/filters.js';
import { buildLadder, fpsOf, HLS_SEGMENT_SECONDS, outputFrameRate, rungDimensions, selectRungs } from '../dist/encoding/ladder.js';
import { encoderMemoryMiB, MAX_NVENC_SESSIONS, planPasses } from '../dist/encoding/plan.js';
import { parseMediaPlaylist, peakBandwidth, renderMasterPlaylist, videoCodecTag } from '../dist/encoding/playlist.js';
import { Semaphore } from '../dist/encoding/semaphore.js';
import { parsePosition, runFfmpeg } from '../dist/ffmpeg.js';
import { createProgressReporter } from '../dist/progress.js';

const rate = (num, den = 1) => ({ num, den });
const qualities = (width, height, max) => selectRungs(width, height, max).map((r) => r.quality);

/* ─── Ladder ──────────────────────────────────────────────────────────── */

test('the rungs follow the shape of the video, and never enlarge it', () => {
  assert.deepEqual(qualities(1920, 1080), ['360p', '480p', '720p', '1080p']);
  assert.deepEqual(qualities(3840, 2160).at(-1), '2160p');
  // A phone video keeps its full definition, and a wide film its top quality.
  assert.deepEqual(rungDimensions(1080, 1920, selectRungs(1080, 1920).at(-1)), { width: 1080, height: 1920 });
  assert.equal(qualities(1080, 1920).at(-1), '1080p');
  assert.deepEqual(rungDimensions(1920, 800, selectRungs(1920, 800).at(-1)), { width: 1920, height: 800 });
  assert.equal(qualities(1920, 800).at(-1), '1080p');
  // Smaller than the smallest rung: one rendition, at the size of the source.
  assert.deepEqual(qualities(200, 100), ['360p']);
  assert.deepEqual(rungDimensions(200, 100, selectRungs(200, 100)[0]), { width: 200, height: 100 });
  for (const [w, h] of [[1921, 1081], [853, 479], [1279, 721]]) {
    for (const rung of selectRungs(w, h)) {
      const size = rungDimensions(w, h, rung);
      assert.equal(size.width % 2 + size.height % 2, 0, `${w}×${h} gives ${size.width}×${size.height}`);
    }
  }
});

test('a maximum resolution cuts the ladder, never below its first rung', () => {
  assert.deepEqual(qualities(3840, 2160, '720p'), ['360p', '480p', '720p']);
  assert.deepEqual(qualities(3840, 2160, '360p'), ['360p']);
  assert.deepEqual(qualities(1280, 720, '4320p'), ['360p', '480p', '720p']);
});

test('output frame rate: exact on constant sources, plausible on the others', () => {
  assert.deepEqual(outputFrameRate(rate(30000, 1001), rate(30000, 1001)), rate(30000, 1001));
  assert.deepEqual(outputFrameRate(rate(25), rate(25)), rate(25));
  // 120 fps → 60, 100 → 50, 144 → 48: always a divisor, so no uneven motion.
  assert.equal(fpsOf(outputFrameRate(rate(120), rate(120))), 60);
  assert.equal(fpsOf(outputFrameRate(rate(100), rate(100))), 50);
  assert.equal(fpsOf(outputFrameRate(rate(144), rate(144))), 48);
  // Variable rates: the nominal one when it is plausible, else 30 or 60.
  assert.deepEqual(outputFrameRate(rate(287, 10), rate(30)), rate(30));
  assert.deepEqual(outputFrameRate(rate(24), rate(90000)), rate(30));
  assert.deepEqual(outputFrameRate(rate(55), rate(90000)), rate(60));
  // Unreadable, and one image per second.
  assert.deepEqual(outputFrameRate(null, null), rate(30));
  assert.deepEqual(outputFrameRate(null, rate(90000)), rate(30));
  assert.equal(fpsOf(outputFrameRate(rate(1), rate(1))), 10);
});

test('keyframes fall on the same instants in every rung, one per segment', () => {
  for (const frameRate of [rate(24000, 1001), rate(24), rate(25), rate(30000, 1001), rate(30), rate(48), rate(50), rate(60000, 1001), rate(60)]) {
    const ladder = buildLadder({ width: 1920, height: 1080, frameRate });
    const seconds = ladder.map((r) => (r.gop * r.frameRate.den) / r.frameRate.num);
    for (const s of seconds) {
      assert.ok(Math.abs(s - seconds[0]) < 1e-9, `${fpsOf(frameRate)} fps: ${seconds}`);
      assert.ok(s >= HLS_SEGMENT_SECONDS - 1e-6 && s < HLS_SEGMENT_SECONDS + 0.1, `${fpsOf(frameRate)} fps: ${s}s`);
    }
    for (const r of ladder) assert.ok(Number.isInteger(r.gop));
  }
  // The small rungs of a fast video play at half its rate.
  const fast = buildLadder({ width: 1920, height: 1080, frameRate: rate(60) });
  assert.deepEqual(fast.map((r) => fpsOf(r.frameRate)), [30, 30, 60, 60]);
});

/* ─── Encoders ────────────────────────────────────────────────────────── */

const available = (...names) => ({ names: new Set(names), vaapiDevice: null });
const SOFTWARE = ['libx264', 'libsvtav1', 'libx265'];
const NVIDIA = ['h264_nvenc', 'hevc_nvenc', 'av1_nvenc'];
const HD = { width: 1920, height: 1080 };
const pick = (codec, requested, size, ...names) => pickEncoder(codec, requested, size, available(...names))?.name ?? null;

test('the encoder asked for is used when it works here, the CPU otherwise', () => {
  assert.equal(pick('h264', 'auto', HD, ...SOFTWARE), 'libx264');
  assert.equal(pick('av1', 'auto', HD, ...SOFTWARE, ...NVIDIA), 'av1_nvenc');
  assert.equal(pick('av1', 'software', HD, ...SOFTWARE, ...NVIDIA), 'libsvtav1');
  assert.equal(pick('hevc', 'nvenc', HD, ...SOFTWARE), 'libx265');
  assert.equal(pick('h264', 'vaapi', HD, ...SOFTWARE, ...NVIDIA), 'libx264', 'never another card than the one asked for');
  // A card without AV1, and sizes a card refuses.
  assert.equal(pick('av1', 'auto', HD, ...SOFTWARE, 'h264_nvenc'), 'libsvtav1');
  assert.equal(pick('h264', 'nvenc', { width: 7680, height: 4320 }, ...SOFTWARE, ...NVIDIA), 'libx264');
  assert.equal(pick('h264', 'nvenc', { width: 640, height: 90 }, ...SOFTWARE, ...NVIDIA), 'libx264');
  assert.equal(pick('av1', 'auto', { width: 96, height: 54 }, ...SOFTWARE), null);
});

test('every encoder caps its bitrate, fixes its keyframes and accepts each quality', () => {
  for (const encoder of ENCODERS) {
    for (const quality of ['fast', 'balanced', 'high']) {
      const args = encoder.args({ quality, gop: 180, maxrateKbps: 6000, threads: 8 });
      assert.ok(args.every((a) => typeof a === 'string' && !a.includes('undefined')), encoder.name);
      assert.equal(args[args.indexOf('-maxrate') + 1], '6000k', encoder.name);
      assert.ok(args.join(' ').includes('180'), encoder.name);
      if (encoder.codec === 'hevc') assert.ok(args.includes('hvc1'), 'Apple players need the hvc1 tag');
    }
  }
  assert.deepEqual([1, 2, 4, 8, 16, 32].map(svtParallelism), [1, 2, 3, 4, 5, 6]);
});

test('only VAAPI needs a device and an upload to it', () => {
  assert.deepEqual(hardwareInputArgs(['software', 'nvenc'], '/dev/dri/renderD128'), []);
  assert.ok(hardwareInputArgs(['vaapi'], '/dev/dri/renderD128').join(' ').includes('vaapi=va:/dev/dri/renderD128'));
  assert.deepEqual(encoderInputFilters('nvenc'), []);
  assert.ok(encoderInputFilters('vaapi').includes('hwupload'));
});

/* ─── Planning ────────────────────────────────────────────────────────── */

const probe = (over = {}) => ({
  duration: 60, width: 1920, height: 1080, videoStreamIndex: 0, audioStreamIndex: 1,
  pixFmt: 'yuv420p', colorSpace: null, colorTransfer: null, colorPrimaries: null, isHdr: false, interlaced: false,
  averageFrameRate: rate(30), nominalFrameRate: rate(30), ...over,
});
const outputsOf = (source, options = {}, names = SOFTWARE) => planOutputs({
  source: probe(source), settings: resolveEncoding(ENCODING_DEFAULTS, options), available: available(...names), generation: 'Ab3_x-9z',
});

test('outputs: H.264 always, the other codecs complete or not at all', () => {
  const dirs = outputsOf().map((o) => o.dir);
  assert.deepEqual(dirs, [
    '360p-h264-Ab3_x-9z', '480p-h264-Ab3_x-9z', '720p-h264-Ab3_x-9z', '1080p-h264-Ab3_x-9z',
    '360p-av1-Ab3_x-9z', '480p-av1-Ab3_x-9z', '720p-av1-Ab3_x-9z', '1080p-av1-Ab3_x-9z',
  ]);
  assert.deepEqual(new Set(outputsOf({}, { codecs: ['av1'] }).map((o) => o.encoder.codec)), new Set(['h264', 'av1']));
  assert.deepEqual(new Set(outputsOf({}, { codecs: ['h264'] }).map((o) => o.encoder.codec)), new Set(['h264']));
  assert.deepEqual(new Set(outputsOf({}, {}, ['libx264']).map((o) => o.encoder.codec)), new Set(['h264']));
  assert.throws(() => outputsOf({}, {}, ['libsvtav1']), /no working H\.264 encoder/);
  const [h264, av1] = [outputsOf().at(3), outputsOf().at(-1)];
  assert.ok(av1.maxrateKbps < h264.maxrateKbps, 'the same picture needs fewer bits in AV1');
});

test('one pass when memory allows, several that each fit when it does not', () => {
  const outputs = outputsOf({ width: 3840, height: 2160 });
  const plan = (memoryBudgetMiB, list = outputs) =>
    planPasses(list, { source: { width: 3840, height: 2160 }, quality: 'balanced', threads: 8, memoryBudgetMiB });
  assert.equal(plan(100_000).length, 1);
  const small = plan(4_000);
  assert.ok(small.length > 1);
  assert.deepEqual(small.flatMap((p) => p.outputs.map((o) => o.dir)).sort(), outputs.map((o) => o.dir).sort());
  for (const pass of small) {
    assert.equal(pass.threads.length, pass.outputs.length);
    assert.ok(pass.threads.every((n) => n >= 1 && n <= 8));
    if (pass.outputs.length > 1) {
      const memory = pass.outputs.reduce((sum, o, i) => sum + encoderMemoryMiB(o, pass.threads[i], 'balanced'), 0);
      assert.ok(memory <= 4_000, `${memory} MiB`);
    }
  }
  assert.ok(Math.abs(small.reduce((sum, p) => sum + p.weight, 0) - 1) < 1e-9);
  // Nothing fits: still one pass per output, never none.
  assert.equal(plan(1).length, outputs.length);
  // A card opens a limited number of sessions at once.
  const gpu = outputsOf({ width: 3840, height: 2160 }, { codecs: ['h264', 'av1'] }, [...SOFTWARE, ...NVIDIA]);
  const passes = plan(100_000, gpu);
  for (const pass of passes) assert.ok(pass.outputs.length <= MAX_NVENC_SESSIONS);
  // Measured on a card: 75 s for the large qualities, 9 s for the small ones.
  assert.deepEqual(passes.map((p) => Math.round(p.weight * 10)), [9, 1]);
});

test('GPU sessions are shared fairly between jobs', async () => {
  const semaphore = new Semaphore(8);
  const first = await semaphore.acquire(5);
  let second = false;
  const waiting = semaphore.acquire(20).then((release) => { second = true; return release; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(second, false);
  first();
  first();
  const release = await waiting;
  let third = false;
  const last = semaphore.acquire(1).then((r) => { third = true; return r; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(third, false, 'releasing twice gives nothing back');
  release();
  (await last)();
  (await semaphore.acquire(0))();
});

/* ─── Filter graph ────────────────────────────────────────────────────── */

const graphOf = (source, sizes, sprite = null, capabilities = { tonemapx: true, hdrToneMapping: true }) => buildFilterGraph(
  probe(source), capabilities, sizes.map(([width, height, fps = 30]) => ({ width, height, frameRate: rate(fps), encoderFilters: [] })), sprite,
);

test('the source is decoded and converted once, and a size shared by two codecs is scaled once', () => {
  const sprite = { interval: 5, cols: 5, rows: 3, thumbWidth: 160, thumbHeight: 90 };
  const { graph, videoLabels, spriteLabel } = graphOf({}, [[640, 360], [1920, 1080], [640, 360], [1920, 1080]], sprite);
  assert.equal(graph.match(/\[0:0\]/g).length, 1);
  assert.equal(graph.match(/scale=640:360/g).length, 1);
  assert.deepEqual(videoLabels, ['v0', 'v1', 'v2', 'v3']);
  assert.equal(spriteLabel, 'sprite');
  assert.match(graph, /\[preview\]fps=1\/5,scale=160:90,tile=5x3\[sprite\]/);
  // Every label written is read once, and the other way round.
  const labels = [...graph.matchAll(/\[([a-z]+\d*)\]/g)].map((m) => m[1]);
  for (const label of new Set(labels)) {
    assert.equal(labels.filter((l) => l === label).length, [...videoLabels, 'sprite'].includes(label) ? 1 : 2, label);
  }
});

test('frame rate, deinterlacing and HDR are handled before the split', () => {
  assert.match(graphOf({}, [[640, 360, 30], [1280, 720, 60]]).graph, /fps=60\/1.*split.*fps=30\/1/s);
  assert.match(graphOf({ interlaced: true }, [[640, 360]]).graph, /bwdif/);
  assert.doesNotMatch(graphOf({}, [[640, 360]]).graph, /bwdif|tonemap/);
  const hdr = { isHdr: true, colorTransfer: 'smpte2084', pixFmt: 'yuv420p10le' };
  assert.match(graphOf(hdr, [[640, 360]]).graph, /tonemapx/);
  assert.match(graphOf(hdr, [[640, 360]], null, { tonemapx: false, hdrToneMapping: true }).graph, /zscale/);
  assert.doesNotMatch(graphOf(hdr, [[640, 360]], null, { tonemapx: false, hdrToneMapping: false }).graph, /tonemap/);
});

test('colors are always tagged, with values FFmpeg accepts', () => {
  const after = (over) => colorFilters({ ...probe(), ...over }).after[0];
  assert.match(after({}), /colorspace=bt709:color_primaries=bt709:color_trc=bt709/);
  assert.match(after({ width: 640, height: 480 }), /colorspace=smpte170m/);
  assert.match(after({ colorSpace: 'bt470bg', colorPrimaries: 'bt470bg', colorTransfer: 'gamma28' }), /colorspace=bt470bg:color_primaries=bt470bg:color_trc=smpte170m/);
  // A value taken from the file never reaches the graph unless it is known.
  assert.doesNotMatch(after({ colorSpace: 'x;[0:0]null', colorTransfer: 'y,drawtext', colorPrimaries: 'z' }), /null|drawtext|z/);
  assert.match(colorFilters({ ...probe(), pixFmt: 'rgb24' }).scale, /out_color_matrix=bt709/);
});

/* ─── Playlists ───────────────────────────────────────────────────────── */

test('codec strings come from what was encoded', () => {
  const init = (box, ...bytes) => Buffer.concat([Buffer.from('....moov....'), Buffer.from(box), Buffer.from(bytes)]);
  assert.equal(videoCodecTag(init('avcC', 1, 0x64, 0x00, 0x28), 'h264'), 'avc1.640028');
  assert.equal(videoCodecTag(init('av1C', 0x81, 0x08, 0x0c, 0), 'av1'), 'av01.0.08M.08');
  assert.equal(videoCodecTag(init('av1C', 0x81, 0x0d, 0x4c, 0), 'av1'), 'av01.0.13M.10');
  assert.equal(
    videoCodecTag(init('hvcC', 1, 0x01, 0x60, 0, 0, 0, 0x90, 0, 0, 0, 0, 0, 120), 'hevc'), 'hvc1.1.6.L120.90',
  );
  assert.equal(videoCodecTag(init('avcC', 1), 'h264'), null);
  assert.equal(videoCodecTag(Buffer.from('nothing here'), 'av1'), null);
});

test('media playlists: segments, durations and initialization file', () => {
  const playlist = parseMediaPlaylist('#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:6.000000,\nsegment_00000.m4s\n#EXTINF:2.5,\nsegment_00001.m4s\n#EXT-X-ENDLIST\n');
  assert.equal(playlist.init, 'init.mp4');
  assert.equal(playlist.duration, 8.5);
  assert.deepEqual(playlist.segments.map((s) => s.file), ['segment_00000.m4s', 'segment_00001.m4s']);
});

test('the announced bitrate is the measured peak, short last segment aside', () => {
  const mbit = (n) => (n * 1_000_000) / 8;
  assert.equal(peakBandwidth([{ bytes: mbit(12), duration: 6 }, { bytes: mbit(24), duration: 6 }, { bytes: mbit(3), duration: 0.1 }]), 4_426_230);
  assert.equal(peakBandwidth([{ bytes: mbit(2), duration: 1 }]), 2_000_000);
  assert.equal(peakBandwidth([]), 0);
});

test('master playlist: H.264 first, exact sizes, no audio codec on a silent video', () => {
  const variant = { playlistPath: '720p-h264-Ab3_x-9z/index.m3u8', codecTag: 'avc1.64001f', hasAudio: true, width: 1280, height: 720, frameRate: rate(30000, 1001), bandwidth: 2_500_000, averageBandwidth: 1_800_000 };
  const master = renderMasterPlaylist([variant, { ...variant, hasAudio: false, codecTag: 'av01.0.05M.08', playlistPath: '720p-av1-Ab3_x-9z/index.m3u8' }]);
  assert.match(master, /^#EXTM3U\n#EXT-X-VERSION:6\n/);
  assert.match(master, /BANDWIDTH=2500000,AVERAGE-BANDWIDTH=1800000,RESOLUTION=1280x720,FRAME-RATE=29\.970,CODECS="avc1\.64001f,mp4a\.40\.2"\n720p-h264/);
  assert.match(master, /CODECS="av01\.0\.05M\.08"\n720p-av1/);
  assert.ok(master.indexOf('avc1') < master.indexOf('av01'));
});

/* ─── Progress ────────────────────────────────────────────────────────── */

test('positions in FFmpeg’s output', () => {
  assert.equal(parsePosition('out_time_us=1500000'), 1.5);
  assert.equal(parsePosition('encoded=12.0417'), 12.0417);
  assert.equal(parsePosition('encoded=0'), 0);
  for (const line of ['out_time_us=N/A', 'out_time_us=-23000', 'encoded=-0.04', 'encoded=N/A', 'frame=10', 'progress=end', '']) {
    assert.equal(parsePosition(line), null, line);
  }
});

test('a pass that advances is never taken for a stalled one, a silent one is stopped', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'stall-test-'));
  const { PATH } = process.env;
  t.after(async () => {
    process.env.PATH = PATH;
    await rm(dir, { recursive: true, force: true });
  });
  // Ten frames, one every 100 ms, in chunks that cut lines; or nothing at all.
  await writeFile(path.join(dir, 'ffmpeg'), `#!${process.execPath}
let n = 0;
const silent = process.argv.includes('silent');
const timer = setInterval(() => {
  n += 1;
  if (!silent) process.stdout.write((n > 1 ? n - 1 + '\\n' : '') + 'progress=continue\\nencoded=');
  if (n === (silent ? 100 : 11)) clearInterval(timer);
}, 100);
`);
  await writeFile(path.join(dir, 'package.json'), '{"type":"commonjs"}');
  await chmod(path.join(dir, 'ffmpeg'), 0o755);
  process.env.PATH = `${dir}${path.delimiter}${PATH}`;
  const positions = [];
  await runFfmpeg(['advancing'], { stallTimeoutMs: 700, onProgress: ({ seconds }) => positions.push(seconds) });
  assert.deepEqual(positions, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  await assert.rejects(runFfmpeg(['silent'], { stallTimeoutMs: 700 }), /made no progress/);
});

test('job progress only goes forward, is written now and then, and stops for good', async () => {
  const writes = [];
  let clock = 0;
  const reporter = createProgressReporter(async (values) => { writes.push(values); if (writes.length === 2) throw new Error('database away'); }, () => clock);
  await reporter.step('probing');
  await reporter.step('transcoding');
  reporter.fraction(0.5);
  assert.equal(writes.length, 2, 'too early for another write');
  clock += 5_000;
  reporter.fraction(0.5);
  reporter.fraction(0.2);
  reporter.fraction(Number.NaN);
  await reporter.step('uploading');
  await reporter.stop();
  reporter.fraction(1);
  await reporter.step('downloading');
  assert.deepEqual(writes.map((w) => w.currentStep), ['probing', 'transcoding', 'transcoding', 'uploading']);
  const percents = writes.map((w) => w.progress);
  assert.deepEqual(percents, [...percents].sort((a, b) => a - b));
  assert.ok(percents.at(-1) < 100);
});

/* ─── Failures ────────────────────────────────────────────────────────── */

/** Writes what FFmpeg would for each HLS output, or fails when FAKE_FAIL matches its command line. */
const FAKE_FFMPEG = `#!${process.execPath}
const { appendFileSync, writeFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const args = process.argv.slice(2);
const encoders = args.filter((_, i) => args[i - 1] === '-c:v');
appendFileSync(process.env.FAKE_LOG, encoders.join('+') + (args.join(' ').includes('sprite') ? '+sprite' : '') + '\\n');
const fail = (process.env.FAKE_FAIL || '').split(',').filter(Boolean);
if (fail.some((f) => (f === 'many' ? encoders.length > 1 : encoders.includes(f)))) { console.error('simulated failure'); process.exit(1); }
const box = (name) => name.includes('264') ? ['avcC', 1, 0x64, 0, 0x1f] : ['av1C', 0x81, 0x05, 0x0c, 0];
args.filter((a) => a.endsWith('index.m3u8')).forEach((playlist, i) => {
  const [type, ...bytes] = box(encoders[i]);
  writeFileSync(join(dirname(playlist), 'init.mp4'), Buffer.concat([Buffer.from('init' + type), Buffer.from(bytes)]));
  writeFileSync(join(dirname(playlist), 'segment_00000.m4s'), Buffer.alloc(75000));
  writeFileSync(playlist, '#EXTM3U\\n#EXT-X-MAP:URI="init.mp4"\\n#EXTINF:6.0,\\nsegment_00000.m4s\\n#EXT-X-ENDLIST\\n');
});
console.log('out_time_us=60000000\\nprogress=end');
`;

async function encodeWith(t, fail, { names = SOFTWARE, options = {}, source = { width: 854, height: 480 } } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'encode-test-'));
  const { PATH } = process.env;
  t.after(async () => {
    process.env.PATH = PATH;
    delete process.env.FAKE_FAIL;
    await rm(dir, { recursive: true, force: true });
  });
  await writeFile(path.join(dir, 'ffmpeg'), FAKE_FFMPEG);
  await writeFile(path.join(dir, 'package.json'), '{"type":"commonjs"}');
  await chmod(path.join(dir, 'ffmpeg'), 0o755);
  Object.assign(process.env, { PATH: `${dir}${path.delimiter}${PATH}`, FAKE_LOG: path.join(dir, 'log'), FAKE_FAIL: fail });
  const outputDir = path.join(dir, 'out');
  const progress = [];
  const result = await encodeRenditions({
    sourcePath: path.join(dir, 'source.mp4'), source: probe(source), outputDir, generation: 'Ab3_x-9z',
    settings: resolveEncoding(ENCODING_DEFAULTS, options), available: available(...names),
    capabilities: { tonemapx: true, hdrToneMapping: true, encoderStats: true, version: '8' }, threads: 4, memoryBudgetMiB: 8_000,
    sprite: { layout: { interval: 5, cols: 5, rows: 3, thumbWidth: 160, thumbHeight: 90 }, file: path.join(dir, 'sprite.jpg') },
    onProgress: (f) => progress.push(f),
  }).then((renditions) => ({ renditions }), (error) => ({ error }));
  const runs = (await readFile(path.join(dir, 'log'), 'utf8')).trim().split('\n');
  return { ...result, runs, progress, dirs: (await readdir(outputDir)).sort() };
}

test('everything in one FFmpeg run, measured from what it wrote', async (t) => {
  const { renditions, runs, progress } = await encodeWith(t, '');
  assert.deepEqual(runs, ['libx264+libx264+libsvtav1+libsvtav1+sprite']);
  assert.deepEqual(renditions.map((r) => `${r.quality} ${r.codec} ${r.encoder}`), [
    '360p h264 libx264', '480p h264 libx264', '360p av1 libsvtav1', '480p av1 libsvtav1',
  ]);
  assert.equal(renditions[0].playlistPath, '360p-h264-Ab3_x-9z/index.m3u8');
  assert.equal(renditions[0].codecTag, 'avc1.64001f');
  assert.equal(renditions[0].bandwidth, 100_000);
  assert.equal(progress.at(-1), 1);
});

test('a graphics card that fails is replaced by the CPU', async (t) => {
  const { renditions, runs } = await encodeWith(t, 'h264_nvenc,av1_nvenc', { names: [...SOFTWARE, ...NVIDIA] });
  assert.equal(runs.length, 2);
  assert.match(runs[1], /^libx264\+libx264\+libsvtav1\+libsvtav1\+sprite$/);
  assert.ok(renditions.every((r) => r.encoder.startsWith('lib')));
});

test('a run that fails as a whole is done one output at a time, preview included', async (t) => {
  const { renditions, runs } = await encodeWith(t, 'many');
  assert.deepEqual(runs.slice(1), ['libx264+sprite', 'libx264', 'libsvtav1', 'libsvtav1']);
  assert.equal(renditions.length, 4);
});

test('a codec that cannot be encoded is dropped whole, and the video is still published', async (t) => {
  const { renditions, dirs, runs } = await encodeWith(t, 'libsvtav1');
  assert.deepEqual(renditions.map((r) => r.codec), ['h264', 'h264']);
  assert.deepEqual(dirs, ['360p-h264-Ab3_x-9z', '480p-h264-Ab3_x-9z']);
  assert.equal(runs.filter((r) => r === 'libsvtav1').length, 1, 'its other qualities are not tried');
});

test('without H.264 the video fails, with FFmpeg’s own message', async (t) => {
  const { error } = await encodeWith(t, 'libx264');
  assert.match(error.message, /simulated failure/);
});
