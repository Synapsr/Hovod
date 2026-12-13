import https from 'node:https';
import type { WebhookEvent } from './constants.js';
import { BlockedUrlError, parsePublicHttpUrl, publicLookup } from './url-guard.js';

const TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 16 * 1024;
/** Some receivers (WAFs, API gateways) reject requests without a User-Agent. */
const USER_AGENT = 'Hovod-Webhook/1';

/** Return a safe failure reason, or null once the response is complete. */
function post(url: URL, payload: string, signal: AbortSignal): Promise<string | null> {
  return new Promise((resolve, reject) => {
    // Keep the original host for SNI and certificate verification. A fresh
    // socket uses only the DNS answers checked by publicLookup.
    const req = https.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
      lookup: publicLookup,
      agent: false,
      rejectUnauthorized: true,
      signal,
    }, (res) => {
      const status = res.statusCode ?? 0;
      res.on('error', reject);
      if (status < 200 || status >= 300) {
        // Never follow Location or wait for an error body.
        res.destroy();
        resolve(`HTTP ${status}`);
        return;
      }

      let bytes = 0;
      res.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > MAX_RESPONSE_BYTES) {
          resolve('response too large');
          res.destroy();
        }
      });
      res.on('end', () => resolve(null));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

/** Best-effort delivery. URLs and exception messages may contain secrets. */
export async function deliverWebhook(target: string, event: WebhookEvent, payload: string): Promise<void> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let host = 'invalid-host';
  let reason: string | null;
  try {
    const url = new URL(target);
    host = url.hostname || host;
    parsePublicHttpUrl(url, { requireHttps: true });
    reason = await post(url, payload, signal);
  } catch (error) {
    reason = signal.aborted ? 'timeout'
      : error instanceof BlockedUrlError ? 'blocked target'
      : 'request failed';
  }
  if (reason) console.warn(`[webhook] ${event} to ${host} failed: ${reason}`);
}
