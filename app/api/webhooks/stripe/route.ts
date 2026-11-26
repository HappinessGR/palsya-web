import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { eq } from "drizzle-orm";
import { db } from "../../../../src/db";
import { stripeEvents } from "../../../../src/db/schema/subscriptions";
import { stripeClient } from "../../../../lib/billing/stripe";
import { subscriptionIdOfInvoice, syncSubscriptionFromStripe } from "../../../../lib/billing/sync";
import { attachCardFromSetupIntent, CardSetupError } from "../../../../lib/billing/trial-subscription.service";
import { sendPaymentFailedEmail, sendTrialEndingEmail } from "../../../../lib/billing/notify";

/**
 * Stripe webhook. Events to enable on the endpoint in the Stripe dashboard:
 *   customer.subscription.created / updated / deleted / trial_will_end,
 *   checkout.session.completed, invoice.paid, invoice.payment_failed,
 *   setup_intent.succeeded
 *
 * Every event is verified with STRIPE_WEBHOOK_SECRET, recorded in
 * stripe_events so a redelivery is not handled twice, and subscription
 * changes are re-read from Stripe (lib/billing/sync.ts) rather than taken
 * from the payload, so late or out-of-order events can't write stale data.
 */
export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");

  let event: Stripe.Event;
  try {
    event = stripeClient().webhooks.constructEvent(body, signature as string, process.env.STRIPE_WEBHOOK_SECRET as string);
  } catch (err) {
    console.error("Stripe webhook signature verification failed", err);
    return new NextResponse("Webhook signature verification failed", { status: 400 });
  }

  // Claim the event first; a redelivery of an event already handled stops here.
  const claimed = await db
    .insert(stripeEvents)
    .values({ id: event.id, type: event.type })
    .onConflictDoNothing()
    .returning({ id: stripeEvents.id });
  if (claimed.length === 0) return NextResponse.json({ received: true, duplicate: true });

  try {
    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed": {
        await syncSubscriptionFromStripe(event.data.object.id);
        break;
      }

      case "customer.subscription.trial_will_end": {
        await syncSubscriptionFromStripe(event.data.object.id);
        await sendTrialEndingEmail(event.data.object.id);
        break;
      }

      case "checkout.session.completed": {
        const session = event.data.object;
        const clerkUserId = session.metadata?.clerkUserId ?? session.client_reference_id ?? null;
        if (session.subscription) {
          const id = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
          await syncSubscriptionFromStripe(id, clerkUserId);
        }
        break;
      }

      case "invoice.paid": {
        const id = subscriptionIdOfInvoice(event.data.object);
        if (id) await syncSubscriptionFromStripe(id);
        break;
      }

      case "invoice.payment_failed": {
        const id = subscriptionIdOfInvoice(event.data.object);
        if (id) {
          await syncSubscriptionFromStripe(id);
          await sendPaymentFailedEmail(id);
        }
        break;
      }

      case "setup_intent.succeeded": {
        // Backup for the browser's own call to /api/billing/payment-method
        // (e.g. the tab was closed right after the card was confirmed).
        const si = event.data.object;
        const clerkUserId = si.metadata?.clerkUserId;
        if (clerkUserId) {
          await attachCardFromSetupIntent(clerkUserId, si.id).catch((err) => {
            // Not one of ours to attach (no subscription any more, other customer): nothing to retry.
            if (!(err instanceof CardSetupError)) throw err;
          });
        }
        break;
      }

      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error(`Error handling Stripe event ${event.type}`, err);
    // Release the claim so Stripe's retry is processed, and answer 500 so it retries.
    await db.delete(stripeEvents).where(eq(stripeEvents.id, event.id)).catch(() => {});
    return new NextResponse("Webhook handler error", { status: 500 });
  }
}
