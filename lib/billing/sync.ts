import "server-only";
import type Stripe from "stripe";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { subscriptions } from "../../src/db/schema/subscriptions";
import { stripeClient } from "./stripe";
import { flagSameCard } from "../../src/lib/duplicates";

/** Statuses that end a subscription for good. */
const ENDED = new Set(["canceled", "incomplete_expired"]);

function idOf(x: string | { id: string } | null | undefined): string | null {
  if (!x) return null;
  return typeof x === "string" ? x : x.id;
}

/** "visa" + "4242" (and Stripe's card fingerprint) from a payment method, if it is a card. */
function cardOf(
  pm: string | Stripe.PaymentMethod | null | undefined,
): { brand: string; last4: string; fingerprint: string | null } | null {
  if (!pm || typeof pm === "string" || !pm.card) return null;
  return { brand: pm.card.brand, last4: pm.card.last4, fingerprint: pm.card.fingerprint ?? null };
}

/**
 * Copies one Stripe subscription into our `subscriptions` row. It always
 * re-reads the subscription from Stripe rather than trusting a webhook
 * payload, so events that arrive late or out of order can't write stale data.
 *
 * The row is keyed on the patient (clerk_user_id). An event about an OLD,
 * ended subscription never overwrites the row of a newer one.
 */
export async function syncSubscriptionFromStripe(subscriptionId: string, clerkUserIdHint?: string | null): Promise<void> {
  const sub = await stripeClient().subscriptions.retrieve(subscriptionId, {
    expand: ["default_payment_method", "customer.invoice_settings.default_payment_method"],
  });

  const [byId] = await db.select().from(subscriptions).where(eq(subscriptions.stripeSubscriptionId, sub.id));
  const clerkUserId = sub.metadata?.clerkUserId || clerkUserIdHint || byId?.clerkUserId;
  if (!clerkUserId) {
    console.warn(`[billing] subscription ${sub.id} has no clerkUserId; not synced`);
    return;
  }

  const [current] = await db.select().from(subscriptions).where(eq(subscriptions.clerkUserId, clerkUserId));
  if (current && current.stripeSubscriptionId !== sub.id && ENDED.has(sub.status)) {
    // An old subscription ending (e.g. the trial that lapsed before the patient
    // paid through Checkout): the row already tracks the newer one.
    return;
  }

  const customer = sub.customer;
  const customerDefault =
    customer && typeof customer !== "string" && !("deleted" in customer && customer.deleted)
      ? (customer as Stripe.Customer).invoice_settings?.default_payment_method
      : null;
  const card = cardOf(sub.default_payment_method) ?? cardOf(customerDefault as Stripe.PaymentMethod | null);
  const item = sub.items.data[0];

  const values = {
    clerkUserId,
    stripeCustomerId: idOf(sub.customer) as string,
    stripeSubscriptionId: sub.id,
    priceId: item?.price?.id ?? current?.priceId ?? "",
    status: sub.status,
    trialEnd: sub.trial_end ? new Date(sub.trial_end * 1000) : null,
    currentPeriodStart: item ? new Date(item.current_period_start * 1000) : null,
    currentPeriodEnd: item ? new Date(item.current_period_end * 1000) : null,
    cancelAtPeriodEnd: sub.cancel_at_period_end || sub.cancel_at !== null,
    cardBrand: card?.brand ?? null,
    cardLast4: card?.last4 ?? null,
    cardFingerprint: card?.fingerprint ?? null,
    updatedAt: new Date(),
  };

  await db.insert(subscriptions).values(values).onConflictDoUpdate({ target: subscriptions.clerkUserId, set: values });

  // Same card on another patient's subscription: flag for an admin (never blocks).
  if (values.cardFingerprint && values.cardFingerprint !== current?.cardFingerprint) {
    await flagSameCard(clerkUserId, values.cardFingerprint).catch((err) =>
      console.error("[billing] duplicate card check failed", err),
    );
  }
}

/** The subscription id an invoice belongs to (API 2025+ moved it under `parent`). */
export function subscriptionIdOfInvoice(invoice: Stripe.Invoice): string | null {
  return idOf(invoice.parent?.subscription_details?.subscription ?? null);
}
