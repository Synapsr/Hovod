import http from 'node:http';
import https from 'node:https';
import { BlockedUrlError, parsePublicHttpUrl, publicLookup } from '@hovod/db';
import { LIMITS } from './config.js';
import { ToolError } from './errors.js';

/**
 * Download an image an assistant points to (thumbnail, logo) with the same
 * rules as imports: http(s) on standard ports, no credentials in the URL,
 * every address the socket connects to must be public (checked at connect
 * time, so DNS rebinding cannot reach the network inside), no redirects,
 * 10 MB and 10 s in total at most. The type is decided later from the bytes by the
 * REST route, never from this response's headers.
 */
export async function fetchRemoteImage(input: string): Promise<Buffer> {
  let url: URL;
  try {
    url = parsePublicHttpUrl(input);
  } catch (err) {
    throw refused(err instanceof BlockedUrlError ? err.message : 'Invalid URL');
  }

  const client = url.protocol === 'https:' ? https : http;
  return new Promise<Buffer>((resolve, reject) => {
    let settled = false;
    const finish = (error: ToolError | null, body?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      if (error) reject(error);
      else resolve(body!);
    };
    const req = client.request(url, {
      method: 'GET',
      headers: { 'user-agent': 'Hovod-Image-Fetch/1', accept: 'image/png,image/jpeg,image/webp' },
      lookup: publicLookup,
      agent: false,
      timeout: LIMITS.IMAGE_TIMEOUT_MS,
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status < 200 || status >= 300) {
        res.destroy();
        finish(refused(status >= 300 && status < 400
          ? 'The image URL redirects elsewhere; give the final address of the image'
          : `The image URL answered HTTP ${status}`));
        return;
      }
      const declared = Number(res.headers['content-length']);
      if (Number.isFinite(declared) && declared > LIMITS.IMAGE_MAX_BYTES) {
        res.destroy();
        finish(tooLarge());
        return;
      }
      const chunks: Buffer[] = [];
      let bytes = 0;
      res.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > LIMITS.IMAGE_MAX_BYTES) {
          res.destroy();
          finish(tooLarge());
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => finish(null, Buffer.concat(chunks)));
      res.on('error', () => finish(refused('The image download was interrupted')));
    });
    // The whole download, not only each silence, must fit in the budget: a server
    // trickling one byte at a time would otherwise hold the tool call open.
    const deadline = setTimeout(() => {
      finish(refused('The image took too long to download'));
      req.destroy();
    }, LIMITS.IMAGE_TIMEOUT_MS);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (err) => {
      finish(err instanceof BlockedUrlError || (err as { code?: string }).code === 'EBLOCKEDADDR'
        ? refused(err.message)
        : refused(err.message === 'timeout' ? 'The image took too long to download' : 'The image could not be downloaded'));
    });
    req.end();
  });
}

function refused(message: string): ToolError {
  return new ToolError({
    status: 400,
    code: 'image_url_refused',
    message,
    hint: 'Use a public http(s) link that points directly to a JPG, PNG or WebP file (no redirects, no private addresses).',
  });
}

function tooLarge(): ToolError {
  return new ToolError({
    status: 413,
    code: 'payload_too_large',
    message: 'The image is larger than 10 MB.',
    hint: 'Use a smaller image.',
  });
}
