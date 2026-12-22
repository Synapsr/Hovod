#!/usr/bin/env node
import { createWriteStream, realpathSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const usage = 'HOVOD_API_KEY=… node scripts/hovod-export.mjs --url <origin> [--out <directory>] [--concurrency 3] [--hls] [--mp4] [--dry-run]';

const diskFull = error => ['ENOSPC', 'EDQUOT'].includes(error.code);

async function retry(operation, renew = false) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation(attempt);
    } catch (error) {
      const status = error.status;
      if (diskFull(error) || attempt === 3) throw error;
      if (status && status < 500 && ![408, 429].includes(status) && !(renew && status === 403)) throw error;
      await sleep(Math.max(500 * 2 ** attempt, error.retryAfter || 0));
    }
  }
}

async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error(`HTTP ${response.status}`), {
      status: response.status, retryAfter: Number(response.headers.get('retry-after')) * 1000,
    });
  }
  return response;
}

async function sizeOf(file) {
  try {
    return (await stat(file)).size;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

// Only publish complete files. A cancelled download never replaces a good copy.
export async function download(url, file, expected = null, refresh = false, headers = {}, renew) {
  await mkdir(dirname(file), { recursive: true });
  const existing = await sizeOf(file);
  return retry(async attempt => {
    if (!refresh && expected > 0 && existing === expected) return { bytes: existing, skipped: true };
    if (attempt && renew) url = await renew();
    const options = {
      headers: { 'accept-encoding': 'identity', ...headers },
      redirect: headers['X-Api-Key'] ? 'error' : 'follow',
    };
    if (!refresh && existing && expected == null) {
      // HLS segment sizes are known only by the media host. Some CDNs reject HEAD.
      const head = await fetch(url, { ...options, method: 'HEAD', signal: AbortSignal.timeout(60000) });
      if (head.ok && existing === Number(head.headers.get('content-length'))) {
        return { bytes: existing, skipped: true };
      }
    }
    const temp = file + '.part';
    const validator = temp + '.etag';
    const offset = !refresh && expected > 0 && await sizeOf(temp);
    let tag;
    if (offset && offset < expected && await sizeOf(validator)) {
      tag = await readFile(validator, 'utf8');
      options.headers.Range = `bytes=${offset}-`;
      options.headers['If-Range'] = tag;
    }

    const controller = new AbortController();
    const idle = setTimeout(() => controller.abort(), 120_000);
    try {
      const response = await request(url, { ...options, signal: controller.signal });
      const etag = response.headers.get('etag');
      const append = response.status === 206;
      // Some object stores ignore If-Range. Never join bytes from different versions.
      if (append && (!tag || tag !== etag ||
          response.headers.get('content-range') !== `bytes ${offset}-${expected - 1}/${expected}`)) {
        await response.body?.cancel();
        await rm(validator, { force: true });
        throw new Error('Invalid partial response');
      }
      if (!append) {
        await rm(validator, { force: true });
        if (!refresh && expected > 0 && etag?.startsWith('"')) {
          await writeFile(temp, '');
          await writeFile(validator, etag);
        }
      }
      const length = expected ?? (response.headers.has('content-encoding') ? null : Number(response.headers.get('content-length')));
      await pipeline(response.body, async function* (chunks) {
        for await (const chunk of chunks) {
          idle.refresh();
          yield chunk;
        }
      }, createWriteStream(temp, { flags: append ? 'a' : 'w' }));
      const bytes = await sizeOf(temp);
      if (!bytes || (length && bytes !== length)) throw new Error(`Size mismatch (expected ${length}, got ${bytes})`);
      await rename(temp, file);
      await rm(validator, { force: true });
      return { bytes, skipped: false };
    } catch (error) {
      if (!(await sizeOf(validator))) await rm(temp, { force: true });
      throw error;
    } finally {
      clearTimeout(idle);
    }
  }, !!renew);
}

async function writeJson(file, data) {
  const content = JSON.stringify(data, null, 2) + '\n';
  await writeFile(file + '.part', content);
  await rename(file + '.part', file);
  return Buffer.byteLength(content);
}

export function manifest(origin, assets) {
  let files = 0;
  let skipped = 0;
  let bytes = 0;
  for (const asset of assets) {
    for (const file of asset.files) {
      files++;
      if (file.skipped) skipped++;
      bytes += file.bytes;
    }
  }
  const originals = assets.filter(a => a.original === true).length;
  const derived = assets.filter(a => a.original === false).length;
  const noSource = assets.filter(a => a.noSource).length;
  const failures = assets.flatMap(asset => asset.errors.map(error => ({ id: asset.id, error })));
  return {
    version: 1, origin, orgId: assets[0]?.orgId ?? null, exportedAt: new Date().toISOString(),
    summary: { assets: assets.length, originals, derived, noSource, nothingExported: originals + derived === 0, files, skipped, bytes, failures },
    assets,
  };
}

async function exportAsset(item, options, api, auth) {
  const { id, orgId } = item;
  const entry = { id, orgId, files: [], errors: [] };
  const dir = join(options.out, id);
  const endpoint = '/v1/assets/' + id;
  async function attempt(label, operation) {
    try {
      return await operation();
    } catch (error) {
      if (diskFull(error)) throw error;
      entry.errors.push(`${label}: ${error.message}`);
    }
  }

  async function save(name, url, expected, refresh, headers, renew) {
    const file = join(dir, name);
    const result = await download(url, file, expected, refresh, headers, renew);
    entry.files.push({ path: id + '/' + name, ...result });
    return file;
  }

  const asset = await attempt('detail', async () => (await api(endpoint)).data);
  const details = { asset: asset ?? item, comments: [], reactions: [] };
  await attempt('comments, reactions and tracks', async () => {
    let offset = 0;
    for (;;) {
      const { data, pagination } = await api(endpoint + '/export?offset=' + offset);
      details.comments.push(...data.comments);
      details.reactions.push(...data.reactions);
      for (const name of ['transcript.json', 'chapters.json', 'subtitles.vtt']) {
        if (!data.tracks[name]) continue;
        await attempt(name, async () => {
          const file = await save(name, data.tracks[name], null, true);
          const content = await readFile(file, 'utf8');
          if (name === 'subtitles.vtt') details.subtitles = content;
          else details[name.split('.')[0]] = JSON.parse(content);
        });
      }
      if (!pagination.hasMore) break;
      offset += pagination.limit;
    }
  });
  const csv = await attempt('analytics', async () => {
    const { data } = await api(endpoint + '/analytics?period=all&format=daily');
    return data.timeSeries.map(p => [id, p.date, p.sessions, p.views, p.uniqueViewers, p.watchTimeSec].join(',') + '\n').join('');
  });
  await attempt('asset.json', async () => {
    await mkdir(dir, { recursive: true });
    const file = join(dir, 'asset.json');
    entry.files.push({ path: id + '/asset.json', bytes: await writeJson(file, details), skipped: false });
  });

  async function signed(name, query = '') {
    let data;
    try {
      ({ data } = await api(endpoint + '/download' + query));
    } catch (error) {
      // The server may still hold the original on its upload volume: while it
      // is being archived (409), when its archival needs the operator (503), or
      // before it was ever archived because processing is running or failed (404).
      if (query || ![404, 409, 503].includes(error.status)) throw error;
      try {
        await save(name, options.url + endpoint + '/export/source', null, false, auth);
      } catch (local) {
        // Not on the volume either: report the original answer.
        throw local.status === 404 ? error : local;
      }
      return;
    }
    if (!query && data.fileSizeBytes == null) {
      try {
        await save(name, options.url + endpoint + '/export/source', null, false, auth);
        return;
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    }
    await save(name, data.downloadUrl, data.fileSizeBytes, false, {}, async () =>
      (await api(endpoint + '/download' + query)).data.downloadUrl);
  }
  const current = details.asset;
  if (current.hasCustomThumbnail) {
    const ext = current.customThumbnailKey?.match(/\.(jpg|png|webp)$/i)?.[0] ?? '';
    await attempt('thumbnail', () => save('thumbnail' + ext, current.thumbnailUrl, null, true));
  }

  async function saveHls() {
    const { data } = await api(endpoint + '/playback');
    const root = new URL('.', data.manifestUrl);
    async function playlist(name, pattern) {
      const file = await save('hls/' + name, new URL(name, root), null, true);
      const lines = (await readFile(file, 'utf8')).split(/\r?\n/).map(line => line.trim());
      // A fragmented MP4 playlist also names its initialization file, in a tag.
      const paths = lines.map(line => line.match(/^#EXT-X-MAP:.*URI="([^"]*)"/)?.[1] ?? line)
        .filter(line => line && !line.startsWith('#'));
      if (lines[0] !== '#EXTM3U' || !paths.length || paths.some(path => !pattern.test(path))) {
        throw new Error('Unsupported playlist: ' + name);
      }
      return paths;
    }
    // Only follow the relative paths produced by the Hovod HLS encoder.
    for (const variant of await playlist('master.m3u8', /^[\w-]+\/[\w-]+\.m3u8$/)) {
      await attempt(variant, async () => {
        for (const segment of await playlist(variant, /^[\w-]+\.(?:ts|m4s|mp4)$/)) {
          const path = dirname(variant) + '/' + segment;
          await attempt(path, () => save('hls/' + path, new URL(path, root)));
        }
      });
    }
  }

  // Presigning reserves a key before any bytes arrive.
  if (current.status === 'created') {
    entry.noSource = true;
    return { entry, csv };
  }
  if (current.sourceKey) await attempt('source', async () => {
    await signed('source.mp4');
    entry.original = true;
  });

  const derived = !current.sourceKey;
  if (!asset?.renditions?.length) {
    if (derived && current.status === 'error') {
      // A URL import that failed before producing any output has nothing to
      // export, and retrying the export cannot change that.
      entry.noSource = true;
    } else if (derived) {
      entry.errors.push('source: no rendition available, retry after processing');
    }
    return { entry, csv };
  }
  let hls = options.hls;
  if (options.mp4 || derived) await attempt('MP4', async () => {
    const best = asset.renditions.reduce((a, b) => a.bitrateKbps > b.bitrateKbps ? a : b);
    try {
      await signed('download.mp4', '?quality=' + encodeURIComponent(best.quality));
      if (derived) entry.original = false;
    } catch (error) {
      // Older libraries can have playable HLS without a downloadable MP4.
      if (!derived || error.status !== 404) throw error;
      hls = true;
    }
  });
  if (hls) await attempt('HLS', async () => {
    const before = entry.errors.length;
    await saveHls();
    if (derived && entry.errors.length === before) entry.original = false;
  });
  return { entry, csv };
}

export async function run(options, key) {
  const { origin, protocol, href } = new URL(options.url);
  if (!['https:', 'http:'].includes(protocol) || href !== origin + '/' || !key) throw new Error(usage);
  options = { ...options, url: origin };
  const auth = { 'X-Api-Key': key };
  const concurrency = Number(options.concurrency);
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32) throw new Error('Concurrency must be 1–32');
  const api = path => retry(async () => {
    const response = await request(origin + path, {
      headers: auth, redirect: 'error', signal: AbortSignal.timeout(60000),
    });
    return response.json();
  });

  const assets = [];
  let listed = 0;
  let csv;
  let cursor = '';
  try {
    do {
      const { data, pagination } = await api('/v1/assets?limit=200' + (cursor && '&cursor=' + encodeURIComponent(cursor)));
      if (data.some(item => !/^[\w-]+$/.test(item.id))) throw new Error('Invalid asset ID');
      listed += data.length;
      if (options['dry-run']) {
        for (const { id, title, status, sourceKey } of data) {
          console.log(JSON.stringify({
            id, title, status, source: status !== 'created' && !!sourceKey, hls: !!options.hls,
            mp4: status !== 'created' && (!!options.mp4 || !sourceKey),
          }));
        }
      } else {
        if (!csv) {
          const previous = join(options.out, 'manifest.json');
          if (await sizeOf(previous)) {
            const prior = JSON.parse(await readFile(previous, 'utf8'));
            if (prior.origin !== origin || (prior.orgId != null && prior.orgId !== data[0]?.orgId)) {
              throw new Error('Output belongs to a different instance or organization. Use a fresh directory.');
            }
          }
          await mkdir(options.out, { recursive: true });
          csv = await open(join(options.out, 'analytics.csv.part'), 'w');
          await csv.writeFile('assetId,date,sessions,views,uniqueViewers,watchTimeSec\n');
        }
        for (let i = 0; i < data.length; i += concurrency) {
          const results = await Promise.all(data.slice(i, i + concurrency).map(item => exportAsset(item, options, api, auth)));
          for (const { entry, csv: rows } of results) {
            assets.push(entry);
            if (rows) await csv.writeFile(rows);
          }
        }
      }
      cursor = pagination.nextCursor;
      if (pagination.hasMore && !cursor) throw new Error('Missing asset cursor');
    } while (cursor);
  } finally {
    await csv?.close();
  }
  if (!csv) {
    if (listed) return;
    const report = manifest(origin, []);
    console.log(JSON.stringify(report.summary));
    return report;
  }
  await rename(join(options.out, 'analytics.csv.part'), join(options.out, 'analytics.csv'));
  const report = manifest(origin, assets);
  await writeJson(join(options.out, 'manifest.json'), report);
  console.log(JSON.stringify(report.summary));
  return report;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const { values } = parseArgs({ options: {
      url: { type: 'string' }, out: { type: 'string', default: 'hovod-export' },
      concurrency: { type: 'string', default: '3' }, hls: { type: 'boolean' }, mp4: { type: 'boolean' },
      'dry-run': { type: 'boolean' }, help: { type: 'boolean' },
    } });
    if (values.help) console.log(usage);
    else {
      if (!values.url) throw new Error(usage);
      process.umask(0o077);
      const report = await run(values, process.env.HOVOD_API_KEY);
      if (report?.summary.nothingExported || report?.summary.failures.length) process.exitCode = 1;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
