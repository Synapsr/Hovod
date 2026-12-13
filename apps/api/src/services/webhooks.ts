import { eq } from 'drizzle-orm';
import { organizations, deliverWebhook, type WebhookEvent } from '@hovod/db';
import { db } from '../db.js';
import { env } from '../env.js';

/**
 * Dispatch a webhook event.
 *
 * Fires to the WEBHOOK_URL env var (if set) and to the org's configured
 * webhookUrl (if set). All calls are fire-and-forget — failures are logged
 * but never thrown.
 */
export async function dispatchWebhook(
  event: WebhookEvent,
  data: Record<string, unknown>,
  orgId?: string | null,
): Promise<void> {
  const urls: string[] = [];

  // Global webhook URL from environment
  if (env.WEBHOOK_URL) {
    urls.push(env.WEBHOOK_URL);
  }

  // Org-specific webhook URL
  if (orgId) {
    try {
      const [org] = await db.select({ webhookUrl: organizations.webhookUrl })
        .from(organizations)
        .where(eq(organizations.id, orgId))
        .limit(1);
      if (org?.webhookUrl) urls.push(org.webhookUrl);
    } catch { /* non-fatal */ }
  }

  if (urls.length === 0) return;

  const payload = JSON.stringify({ type: event, data, timestamp: new Date().toISOString() });
  await Promise.all(urls.map((url) => deliverWebhook(url, event, payload)));
}
