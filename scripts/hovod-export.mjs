#!/usr/bin/env node
import { createWriteStream } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const usage = 'HOVOD_API_KEY=… node scripts/hovod-export.mjs --url <origin> [--out <directory>] [--concurrency 3] [--hls] [--mp4] [--dry-run]';

async function retry(operation) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const status = error.status;
      if (attempt === 3 || (status && status < 500 && ![408, 429].includes(status))) throw error;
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
export async function download(url, file, expected = null, refresh = false, headers = {}) {
  await mkdir(dirname(file), { recursive: true });
  const existing = await sizeOf(file);
  return retry(async () => {
    if (!refresh && expected > 0 && existing === expected) return { bytes: existing, skipped: true };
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
    const response = await request(url, { ...options, signal: AbortSignal.timeout(12 * 60 * 60 * 1000) });
    const length = expected ?? (response.headers.has('content-encoding') ? null : Number(response.headers.get('content-length')));
    const temp = file + '.part';
    try {
      await pipeline(response.body, createWriteStream(temp));
      const bytes = await sizeOf(temp);
      if (!bytes || (length && bytes !== length)) throw new Error(`Size mismatch (expected ${length}, got ${bytes})`);
      await rename(temp, file);
      return { bytes, skipped: false };
    } finally {
      await rm(temp, { force: true });
    }
  });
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
  const failures = assets.flatMap(asset => asset.errors.map(error => ({ id: asset.id, error })));
  return {
    version: 1, origin, orgId: assets[0]?.orgId ?? null, exportedAt: new Date().toISOString(),
    summary: { assets: assets.length, files, skipped, bytes, failures },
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
      entry.errors.push(`${label}: ${error.message}`);
    }
  }

  async function save(name, url, expected, refresh, headers) {
    const file = join(dir, name);
    const result = await download(url, file, expected, refresh, headers);
    entry.files.push({ path: relative(options.out, file), ...result });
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
    entry.files.push({ path: relative(options.out, file), bytes: await writeJson(file, details), skipped: false });
  });

  async function signed(name, query = '') {
    const { data } = await api(endpoint + '/download' + query);
    if (!query && data.fileSizeBytes == null) {
      try {
        await save(name, options.url + endpoint + '/export/source', null, false, auth);
        return;
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    }
    await save(name, data.downloadUrl, data.fileSizeBytes);
  }
  const current = details.asset;
  if (current.sourceKey) await attempt('source', () => signed('source.mp4'));
  else if (current.sourceUrl || current.durationSec != null) entry.errors.push('source: no archived original');
  else entry.noSource = true;

  if (current.hasCustomThumbnail) {
    await attempt('thumbnail', () => save('thumbnail', current.thumbnailUrl, null, true));
  }
  if (asset?.renditions?.length) {
    if (options.mp4) await attempt('MP4', async () => {
      const best = asset.renditions.reduce((a, b) => a.bitrateKbps > b.bitrateKbps ? a : b);
      await signed('download.mp4', '?quality=' + encodeURIComponent(best.quality));
    });
    if (options.hls) await attempt('HLS', async () => {
      const { data } = await api(endpoint + '/playback');
      const root = new URL('.', data.manifestUrl);
      async function playlist(name, pattern) {
        const file = await save('hls/' + name, new URL(name, root), null, true);
        const lines = (await readFile(file, 'utf8')).split(/\r?\n/).map(line => line.trim());
        const paths = lines.filter(line => line && !line.startsWith('#'));
        if (lines[0] !== '#EXTM3U' || !paths.length || paths.some(path => !pattern.test(path))) {
          throw new Error('Unsupported playlist: ' + name);
        }
        return paths;
      }
      // Only follow the relative paths produced by the Hovod HLS encoder.
      for (const variant of await playlist('master.m3u8', /^[\w-]+\/[\w-]+\.m3u8$/)) {
        await attempt(variant, async () => {
          for (const segment of await playlist(variant, /^[\w-]+\.ts$/)) {
            const path = dirname(variant) + '/' + segment;
            await attempt(path, () => save('hls/' + path, new URL(path, root)));
          }
        });
      }
    });
  }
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
  let csv;
  let cursor = '';
  try {
    do {
      const { data, pagination } = await api('/v1/assets?limit=200' + (cursor && '&cursor=' + encodeURIComponent(cursor)));
      if (data.some(item => !/^[\w-]+$/.test(item.id))) throw new Error('Invalid asset ID');
      if (options['dry-run']) {
        for (const { id, title, status, sourceKey } of data) {
          console.log(JSON.stringify({
            id, title, status, source: !!sourceKey, hls: !!options.hls, mp4: !!options.mp4,
          }));
        }
      } else {
        if (!csv) {
          const previous = join(options.out, 'manifest.json');
          if (await sizeOf(previous)) {
            const prior = JSON.parse(await readFile(previous, 'utf8'));
            if (prior.origin !== origin || prior.orgId !== (data[0]?.orgId ?? null)) {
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
  if (!csv) return;
  await rename(join(options.out, 'analytics.csv.part'), join(options.out, 'analytics.csv'));
  const report = manifest(origin, assets);
  await writeJson(join(options.out, 'manifest.json'), report);
  console.log(JSON.stringify(report.summary));
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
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
      if (report?.summary.failures.length) process.exitCode = 1;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
