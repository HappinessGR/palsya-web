import "server-only";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { subscriptions, type Subscription } from "../../src/db/schema/subscriptions";
import { plans, type Plan } from "../../app/lib/content";
import { appUrl, stripeClient } from "./stripe";
import { syncSubscriptionFromStripe } from "./sync";

const TRIAL_DAYS = 7;

/** Statuses that still give access to the programme. */
const ACCESS = new Set(["trialing", "active"]);
/** Statuses where the patient already has a live subscription (don't sell them a second one). */
const LIVE = new Set(["trialing", "active", "past_due", "unpaid", "incomplete", "paused"]);

async function rowFor(clerkUserId: string) {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.clerkUserId, clerkUserId));
  return sub ?? null;
}

/** Stripe says the object (customer, subscription…) doesn't exist in this account. */
function isMissingInStripe(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === "resource_missing";
}

/**
 * The patient's saved Stripe customer doesn't exist in the current Stripe
 * account (e.g. after moving to a new account). The row was removed, so the
 * patient now has no subscription and can start again from the pricing page.
 */
export class StaleSubscriptionError extends Error {}

async function forgetStaleSubscription(sub: Subscription) {
  console.warn(`Removing subscription row for ${sub.clerkUserId}: Stripe customer not found in this account`);
  await db.delete(subscriptions).where(eq(subscriptions.id, sub.id));
}

/** Runs a Stripe call for this row; if its customer is gone from Stripe, forgets the row and throws StaleSubscriptionError. */
async function withLiveCustomer<T>(sub: Subscription, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (err) {
    if (!isMissingInStripe(err)) throw err;
    await forgetStaleSubscription(sub);
    throw new StaleSubscriptionError("subscription_reset");
  }
}

export function planForPrice(priceId: string | null | undefined): Plan | null {
  return plans.find((p) => p.stripePriceId && p.stripePriceId === priceId) ?? null;
}

export interface StartTrialInput {
  clerkUserId: string;
  email: string;
  name: string;
  priceId: string;
}

/**
 * Starts the cardless trial. Called once, right after a patient's Clerk
 * sign-up completes (app/sign-up/starting-trial), with the plan they picked
 * on the pricing page. No card is needed now: the patient adds one in
 * Settings → Subscription before the trial ends. With no card on file when
 * the trial ends, Stripe cancels the subscription (the patient's choice not
 * to continue) instead of trying to charge.
 */
export async function startCardlessTrial(input: StartTrialInput) {
  const { clerkUserId, email, name, priceId } = input;
  if (!planForPrice(priceId)) throw new Error(`Unknown priceId: ${priceId}`);

  // Idempotency keys: a double request (reload, retry) within 24h returns the
  // same customer/subscription instead of creating a second pair.
  const customer = await stripeClient().customers.create(
    { email, name, metadata: { clerkUserId } },
    { idempotencyKey: `trial-customer-${clerkUserId}` }, // i18n-ignore -- Stripe idempotency key
  );

  const subscription = await stripeClient().subscriptions.create(
    {
      customer: customer.id,
      items: [{ price: priceId }],
      trial_period_days: TRIAL_DAYS,
      trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
      payment_settings: { save_default_payment_method: "on_subscription" },
      metadata: { clerkUserId },
    },
    { idempotencyKey: `trial-subscription-${clerkUserId}` }, // i18n-ignore -- Stripe idempotency key
  );

  await syncSubscriptionFromStripe(subscription.id, clerkUserId);
  return { customerId: customer.id, subscriptionId: subscription.id };
}

/** SetupIntent client secret for the Payment Element — saves a card, no charge. */
export async function createCardSetupIntent(clerkUserId: string) {
  const sub = await rowFor(clerkUserId);
  if (!sub || !LIVE.has(sub.status)) throw new Error(`No live subscription for user ${clerkUserId}`);

  const setupIntent = await withLiveCustomer(sub, () =>
    stripeClient().setupIntents.create({
      customer: sub.stripeCustomerId,
      usage: "off_session",
      automatic_payment_methods: { enabled: true, allow_redirects: "never" },
      metadata: { clerkUserId },
    }),
  );

  return { clientSecret: setupIntent.client_secret };
}

export class CardSetupError extends Error {}

/**
 * Called after stripe.confirmSetup() succeeds (and again by the
 * setup_intent.succeeded webhook, as a backup — it is safe to repeat).
 * Takes the SetupIntent id, never a payment method id from the browser, and
 * checks the SetupIntent really is this patient's before using its card.
 */
export async function attachCardFromSetupIntent(clerkUserId: string, setupIntentId: string) {
  const sub = await rowFor(clerkUserId);
  if (!sub) throw new CardSetupError("no_subscription");

  let si;
  try {
    si = await stripeClient().setupIntents.retrieve(setupIntentId);
  } catch {
    throw new CardSetupError("unknown_setup_intent");
  }
  const customerId = typeof si.customer === "string" ? si.customer : si.customer?.id;
  if (si.status !== "succeeded" || customerId !== sub.stripeCustomerId || si.metadata?.clerkUserId !== clerkUserId) {
    throw new CardSetupError("not_yours_or_not_ready");
  }
  const paymentMethodId = typeof si.payment_method === "string" ? si.payment_method : si.payment_method?.id;
  if (!paymentMethodId) throw new CardSetupError("no_payment_method");

  await stripeClient().customers.update(sub.stripeCustomerId, {
    invoice_settings: { default_payment_method: paymentMethodId },
  });
  await stripeClient().subscriptions.update(sub.stripeSubscriptionId, {
    default_payment_method: paymentMethodId,
  });
  await syncSubscriptionFromStripe(sub.stripeSubscriptionId, clerkUserId);
  return { ok: true as const };
}

export class StartNowError extends Error {}

/**
 * "Start your plan now": ends the free trial early so the paid features
 * unlock today. Stripe charges the saved card at once. Needs a card on file.
 * Returns the new status: "active" when the charge went through, otherwise
 * e.g. "past_due"/"incomplete" when the bank refused or wants 3-D Secure.
 */
export async function endTrialNow(clerkUserId: string): Promise<{ status: string }> {
  const sub = await rowFor(clerkUserId);
  if (!sub || sub.status !== "trialing") throw new StartNowError("not_trialing");
  if (!sub.cardLast4) throw new StartNowError("no_card");

  await withLiveCustomer(sub, () =>
    stripeClient().subscriptions.update(sub.stripeSubscriptionId, { trial_end: "now", proration_behavior: "none" }),
  );
  await syncSubscriptionFromStripe(sub.stripeSubscriptionId, clerkUserId);
  const after = await rowFor(clerkUserId);
  return { status: after?.status ?? "unknown" };
}

/** Route-guard check — reads our own DB, never calls Stripe on the request path. */
export async function hasActiveAccess(clerkUserId: string): Promise<boolean> {
  const sub = await rowFor(clerkUserId);
  return !!sub && ACCESS.has(sub.status);
}

/** What the pricing page, Settings and /api/me need to know about the patient's billing. */
export async function getBillingStatus(clerkUserId: string) {
  const sub = await rowFor(clerkUserId);
  if (!sub) {
    return {
      status: "none" as const,
      trialEnd: null,
      currentPeriodEnd: null,
      planId: null,
      cancelAtPeriodEnd: false,
      card: null,
    };
  }
  return {
    status: sub.status,
    trialEnd: sub.trialEnd,
    currentPeriodEnd: sub.currentPeriodEnd,
    planId: planForPrice(sub.priceId)?.id ?? null,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    card: sub.cardLast4 ? { brand: sub.cardBrand ?? "card", last4: sub.cardLast4 } : null,
  };
}

/** True when the patient already has a subscription that is not over (trial, active, overdue…). */
export function isLiveStatus(status: string): boolean {
  return LIVE.has(status);
}

/**
 * Stripe's hosted Customer Portal: cancel, switch plan, update the card,
 * invoices and receipts. What it allows is configured in the Stripe dashboard.
 */
export async function createPortalSession(clerkUserId: string, returnPath: string) {
  const sub = await rowFor(clerkUserId);
  if (!sub) throw new Error(`No subscription for user ${clerkUserId}`);
  const session = await withLiveCustomer(sub, () =>
    stripeClient().billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: `${appUrl()}${returnPath}`,
      locale: "auto",
    }),
  );
  return { url: session.url };
}

/**
 * For a patient whose trial already ended (status "canceled") or who never
 * started one — a real purchase, Stripe Checkout collects the card and
 * charges immediately, no trial. Refused while a subscription is still live,
 * so nobody ends up paying for two.
 */
export async function createResubscribeCheckoutSession(clerkUserId: string, priceId: string) {
  // priceId arrives from a form/request body — only allow our own plans'
  // prices, never an arbitrary Stripe price from the account.
  if (!planForPrice(priceId)) throw new Error(`Unknown priceId: ${priceId}`);

  const sub = await rowFor(clerkUserId);
  if (sub && LIVE.has(sub.status)) throw new Error("already_subscribed");

  // Reuse the old Stripe customer only if it still exists in this account;
  // otherwise drop the stale row and let Checkout create a new customer.
  let customer: string | undefined = sub?.stripeCustomerId;
  if (sub) {
    try {
      const c = await stripeClient().customers.retrieve(sub.stripeCustomerId);
      if (c.deleted) throw Object.assign(new Error("deleted"), { code: "resource_missing" });
    } catch (err) {
      if (!isMissingInStripe(err)) throw err;
      await forgetStaleSubscription(sub);
      customer = undefined;
    }
  }

  const session = await stripeClient().checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: clerkUserId,
    line_items: [{ price: priceId, quantity: 1 }],
    allow_promotion_codes: true,
    locale: "auto",
    success_url: `${appUrl()}/billing/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl()}/pricing?checkout=cancelled`,
    metadata: { clerkUserId },
    subscription_data: { metadata: { clerkUserId } },
  });

  return { url: session.url };
}

/**
 * After Checkout: copy the new subscription into our DB straight away, so the
 * patient isn't bounced by the access check before the webhook arrives. The
 * session must belong to the signed-in patient.
 */
export async function syncCheckoutSession(clerkUserId: string, sessionId: string): Promise<boolean> {
  const session = await stripeClient().checkout.sessions.retrieve(sessionId);
  const owner = session.metadata?.clerkUserId ?? session.client_reference_id;
  if (owner !== clerkUserId || !session.subscription) return false;
  const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
  await syncSubscriptionFromStripe(subscriptionId, clerkUserId);
  return true;
}

/** An account was deleted: stop billing at once (GDPR deletion, Clerk user.deleted). */
export async function cancelSubscriptionForDeletedUser(clerkUserId: string): Promise<void> {
  const sub = await rowFor(clerkUserId);
  if (!sub || !LIVE.has(sub.status)) return;
  await stripeClient().subscriptions.cancel(sub.stripeSubscriptionId);
  await syncSubscriptionFromStripe(sub.stripeSubscriptionId, clerkUserId);
}
