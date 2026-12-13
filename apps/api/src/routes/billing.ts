import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod/v3';
import type Stripe from 'stripe';
import { organizations, orgMembers, ORG_ROLE, PLAN, SUBSCRIPTION_STATUS } from '@hovod/db';
import { db } from '../db.js';
import { env } from '../env.js';
import { AppError, NotFoundError } from '../middleware/error-handler.js';
import {
  getStripe,
  startCheckout,
  createPortalSession,
  retrieveCheckoutSession,
  syncSubscription,
  endTrialNow,
  claimStripeEvent,
  releaseStripeEvent,
  handleStripeEvent,
} from '../services/billing.js';
import { getOrgEntitlement } from '../services/entitlements.js';
import { BODY_LIMITS, useRawBufferParser } from '../services/body-limit.js';
import { checkoutCurrencyField } from './auth.js';
import { users } from '@hovod/db';

/**
 * Billing routes — registered only in cloud mode (`HOVOD_CLOUD=true`).
 *
 *   POST /v1/billing/checkout { plan, expectTrial?, currency? } → { checkoutUrl, trial }  (409 already_subscribed / trial_unavailable)
 *   POST /v1/billing/sync { sessionId }    → { status, entitlement }  (Checkout return, beats the webhook)
 *   POST /v1/billing/portal                → { url }
 *   POST /v1/billing/orgs/:orgId/end-trial { plan } → { status, entitlement, plan, trial, paymentPending }
 *                                            (start paying now, lifts the trial limits of that org)
 *   POST /v1/billing/webhook               ← Stripe (raw body, signature verified, deduped)
 */

const checkoutBody = z.object({
  plan: z.enum([PLAN.PRO, PLAN.BUSINESS]),
  /** The paywall promised a free trial: refuse (409 trial_unavailable) rather than open a paid Checkout. */
  expectTrial: z.boolean().optional(),
  /** Currency the visitor asked for at signup; used only when the plan's price supports it. */
  currency: checkoutCurrencyField,
});
const endTrialBody = z.object({
  /** The plan the confirmation showed — refused when the org's plan changed meanwhile. */
  plan: z.enum([PLAN.PRO, PLAN.BUSINESS]),
});
const syncBody = z.object({ sessionId: z.string().min(1).max(255) });

/** Statuses for which a new Checkout makes no sense — the portal is the right tool. */
const SUBSCRIBED_STATUSES: string[] = [
  SUBSCRIPTION_STATUS.ACTIVE,
  SUBSCRIPTION_STATUS.TRIALING,
  SUBSCRIPTION_STATUS.PAST_DUE,
];

const BILLING_ADMINS: string[] = [ORG_ROLE.OWNER, ORG_ROLE.ADMIN];

async function requireMember(userId: string | undefined, orgId: string | undefined, roles?: string[]) {
  if (!userId || !orgId) throw new AppError(401, 'Sign in with your account to manage billing');
  const [member] = await db.select({ role: orgMembers.role })
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId)))
    .limit(1);
  if (!member) throw new NotFoundError('Organization not found');
  if (roles && !roles.includes(member.role)) throw new AppError(403, 'Only owners and admins can manage billing');
  return member.role;
}

async function loadOrg(orgId: string) {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
  if (!org) throw new NotFoundError('Organization not found');
  return org;
}

export async function billingRoutes(app: FastifyInstance) {
  /* ─── New Checkout for an existing org (paywall) ─────────── */
  app.post('/v1/billing/checkout', async (request) => {
    await requireMember(request.userId, request.orgId);
    const body = checkoutBody.parse(request.body);
    const org = await loadOrg(request.orgId!);

    // Cheap early answer; startCheckout() decides again under the org lock.
    if (org.subscriptionStatus && SUBSCRIBED_STATUSES.includes(org.subscriptionStatus)) {
      throw new AppError(409, 'This organization already has a subscription — manage it from the billing portal', 'already_subscribed');
    }

    const [me] = await db.select({ email: users.email, name: users.name })
      .from(users).where(eq(users.id, request.userId!)).limit(1);
    if (!me) throw new AppError(401, 'Account not found');

    // Also records the chosen plan, in the same locked decision as the session.
    const checkout = await startCheckout(org, body.plan, { email: me.email, name: me.name, userId: request.userId }, { expectTrial: body.expectTrial, currency: body.currency });

    return { data: { checkoutUrl: checkout.url, url: checkout.url, trial: checkout.trial } };
  });

  /* ─── Checkout return: sync right away (no webhook race) ─── */
  app.post('/v1/billing/sync', async (request) => {
    await requireMember(request.userId, request.orgId);
    const body = syncBody.parse(request.body);
    const org = await loadOrg(request.orgId!);

    const session = await retrieveCheckoutSession(body.sessionId);
    const sessionCustomer = typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null;
    const belongsToOrg = session.client_reference_id === org.id
      || (!!sessionCustomer && sessionCustomer === org.stripeCustomerId);
    if (!belongsToOrg) throw new AppError(403, 'This checkout session belongs to another organization');

    // Re-read from Stripe under the org lock. Only the org's current authorized
    // session may replace a live subscription; a superseded one is ignored.
    const subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id ?? null;
    if (subscriptionId) {
      await syncSubscription(subscriptionId, new Date(), {
        checkout: { orgId: session.client_reference_id === org.id ? org.id : null, sessionId: session.id },
      });
    }

    const entitlement = await getOrgEntitlement(org.id);
    return { data: { status: entitlement.status, entitlement: entitlement.mode, plan: entitlement.plan, trial: entitlement.trial } };
  });

  /* ─── End the free trial now (lifts the trial limits) ────── */
  // The org comes from the path, never from the session token: a dashboard tab
  // left on another org must not convert (and charge) the one currently selected.
  app.post<{ Params: { orgId: string } }>('/v1/billing/orgs/:orgId/end-trial', async (request) => {
    const orgId = request.params.orgId;
    await requireMember(request.userId, orgId, BILLING_ADMINS);
    const body = endTrialBody.parse(request.body ?? {});
    const org = await loadOrg(orgId);
    if (org.subscriptionStatus !== SUBSCRIPTION_STATUS.TRIALING || !org.stripeSubscriptionId) {
      throw new AppError(409, 'This organization is not on a free trial', 'not_trialing');
    }
    if (org.plan !== body.plan) {
      throw new AppError(409, 'The plan of this organization changed — review it before starting the subscription', 'plan_changed');
    }

    // The confirmed plan is checked again against Stripe's current price before anything is billed.
    const result = await endTrialNow({ id: org.id, stripeCustomerId: org.stripeCustomerId, stripeSubscriptionId: org.stripeSubscriptionId }, body.plan);

    const entitlement = await getOrgEntitlement(org.id);
    return {
      data: {
        orgId: org.id,
        status: result?.status ?? entitlement.status,
        entitlement: entitlement.mode,
        plan: entitlement.plan,
        trial: entitlement.trial,
        // The first invoice failed or needs authentication: the card must be fixed in the portal.
        paymentPending: (result?.status ?? entitlement.status) !== SUBSCRIPTION_STATUS.ACTIVE,
      },
    };
  });

  /* ─── Customer portal ────────────────────────────────────── */
  app.post('/v1/billing/portal', async (request) => {
    await requireMember(request.userId, request.orgId, BILLING_ADMINS);
    const org = await loadOrg(request.orgId!);
    if (!org.stripeCustomerId) {
      throw new AppError(400, 'No billing account yet — complete the checkout first', 'no_billing_account');
    }
    const url = await createPortalSession(org.stripeCustomerId);
    return { data: { url } };
  });

  /* ─── Stripe webhook ─────────────────────────────────────── */
  app.register(async function stripeWebhook(scope) {
    // Exact raw bytes for signature verification (the global JSON parser would
    // re-serialise them), bounded by bodyLimit while they are read.
    useRawBufferParser(scope);

    scope.post('/v1/billing/webhook', { bodyLimit: BODY_LIMITS.STRIPE_WEBHOOK }, async (request, reply) => {
      const signature = request.headers['stripe-signature'];
      if (typeof signature !== 'string' || !signature || !env.STRIPE_WEBHOOK_SECRET) {
        return reply.code(400).send({ error: 'Missing Stripe signature' });
      }

      let event: Stripe.Event;
      try {
        event = getStripe().webhooks.constructEvent(request.body as Buffer, signature, env.STRIPE_WEBHOOK_SECRET);
      } catch {
        return reply.code(400).send({ error: 'Invalid Stripe signature' });
      }

      // 1. Dedupe on the event id — Stripe retries until it sees a 2xx.
      const fresh = await claimStripeEvent(event.id, event.type);
      if (!fresh) return { received: true, duplicate: true };

      // 2. Route; 3. internal failure → 500 and forget the event so the retry is processed.
      try {
        const outcome = await handleStripeEvent(event);
        request.log.info({ eventId: event.id, type: event.type, ...outcome }, 'stripe webhook processed');
        return { received: true, handled: outcome.handled };
      } catch (err) {
        request.log.error({ err, eventId: event.id, type: event.type }, 'stripe webhook failed');
        await releaseStripeEvent(event.id);
        return reply.code(500).send({ error: 'Webhook processing failed — Stripe will retry' });
      }
    });
  });
}
