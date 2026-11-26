import "server-only";
import Stripe from "stripe";

// Lazy: the Stripe SDK throws immediately if the key is missing, and Next.js
// evaluates pages and route modules during the build, before STRIPE_SECRET_KEY
// is necessarily set. One client for the whole app (service, sync, webhook).
let _stripe: Stripe | undefined;

export function stripeClient(): Stripe {
  if (!_stripe) {
    // Pinned to the version this package (stripe@22) defaults to — bump
    // deliberately alongside a `stripe` package upgrade, not silently.
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string, {
      apiVersion: "2026-08-26.dahlia",
    });
  }
  return _stripe;
}

/** The app's public URL, for links Stripe sends people back to. */
export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}
