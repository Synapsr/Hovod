import type { FastifyInstance } from 'fastify';
import { isIP } from 'node:net';
import { PLAN, PLAN_LIMITS, TRIAL, isPrivateAddress } from '@hovod/db';
import { pool } from '../db.js';
import { env, isCloud, emailEnabled, trialDays, appUrl } from '../env.js';
import { assistantsEnabled } from '../assistants.js';
import { planPricing } from '../services/billing.js';
import { encodingCapabilities } from '../services/encoding-options.js';

/**
 * Signed upload URLs point at a loopback, private or single-label host
 * (`S3_PUBLIC_ENDPOINT`, else `S3_ENDPOINT`): an AI assistant working from
 * another network cannot upload there, though URL imports still work. Shown as
 * a hint on the dashboard's AI assistants page.
 */
const uploadsNeedPrivateStorage = (() => {
  let host: string;
  try {
    host = new URL(env.S3_PUBLIC_ENDPOINT || env.S3_ENDPOINT).hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  } catch {
    return false;
  }
  if (isIP(host)) return isPrivateAddress(host);
  return !host.includes('.') || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host);
})();

/** Plans advertised to the signup page (cloud only). */
const PLANS = [
  { id: PLAN.PRO, name: 'Pro', limits: PLAN_LIMITS[PLAN.PRO] },
  { id: PLAN.BUSINESS, name: 'Business', limits: PLAN_LIMITS[PLAN.BUSINESS] },
] as const;

/** The advertised plans, priced from Stripe when it answers. */
async function advertisedPlans() {
  if (!isCloud) return [];
  const pricing = await planPricing();
  return PLANS.map((plan) => ({ ...plan, ...(pricing[plan.id] ?? {}) }));
}

export async function healthRoutes(app: FastifyInstance) {
  app.get('/health/live', async () => ({ ok: true }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await pool.query('SELECT 1');
      return { ok: true };
    } catch {
      // 503 so Docker HEALTHCHECK / load balancers actually take the instance out of rotation
      reply.code(503);
      return { ok: false, error: 'Database connection failed' };
    }
  });

  /* Server capabilities (AI availability, cloud mode, plans, email) */
  app.get('/v1/config', async () => ({
    data: {
      aiAvailable: env.AI_ENABLED && !!env.WHISPER_API_URL && !!env.WHISPER_API_KEY,
      chaptersAvailable: !!env.LLM_PROVIDER && !!env.LLM_API_KEY,
      cloud: isCloud,
      plans: await advertisedPlans(),
      // Free trial offered at Checkout (cloud, STRIPE_TRIAL_DAYS > 0). Its limits are
      // capped by the chosen plan's own; minutes count over the whole trial.
      trial: isCloud && trialDays > 0 ? { days: trialDays, limits: PLAN_LIMITS[TRIAL] } : null,
      emailEnabled,
      registrationEnabled: env.REGISTRATION_ENABLED,
      // Choices accepted by `encoding` when processing a video.
      encoding: encodingCapabilities,
      mcp: assistantsEnabled() ? { enabled: true, url: `${appUrl}/mcp`, privateStorage: uploadsNeedPrivateStorage } : { enabled: false, url: null },
    },
  }));
}
