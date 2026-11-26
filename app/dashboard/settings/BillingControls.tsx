"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { loadStripe, type Stripe, type StripeElementLocale } from "@stripe/stripe-js";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";

// One Stripe.js load per page, only once someone opens the card form.
let stripePromise: Promise<Stripe | null> | null = null;
function getStripe() {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  if (!key) return null;
  stripePromise ??= loadStripe(key);
  return stripePromise;
}

/** Stripe's card form has no Afrikaans; it falls back to the browser's language. */
function stripeLocale(locale: string): StripeElementLocale {
  return (["en", "pt", "nl", "es", "fr", "de"].includes(locale) ? locale : "auto") as StripeElementLocale;
}

// The site's look (styles/tokens.css) inside Stripe's iframe.
const APPEARANCE = {
  theme: "stripe" as const,
  variables: {
    colorPrimary: "#0f9488",
    colorText: "#142623",
    colorDanger: "#c2410c",
    borderRadius: "12px",
    fontFamily: "'Plus Jakarta Sans', Segoe UI, Helvetica, Arial, sans-serif",
  },
};

/**
 * "Add a card" / "Replace card" in Settings → Subscription. Saves a card with
 * a SetupIntent (no charge now); the subscription is charged when the trial
 * ends. 3-D Secure, when the bank asks for it, opens inside Stripe's form.
 */
export function CardSection({ hasCard }: { hasCard: boolean }) {
  const t = useTranslations("appSupport.settings.subscription");
  const locale = useLocale();
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const stripe = getStripe();

  async function open() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/setup-intent", { method: "POST" });
      const body = (await res.json()) as { clientSecret?: string; error?: string };
      if (res.status === 409 && body.error === "subscription_reset") {
        // The saved subscription no longer exists in Stripe and was cleared: show "no subscription".
        setError(t("subscriptionReset"));
        router.refresh();
        return;
      }
      if (!res.ok || !body.clientSecret) throw new Error();
      setClientSecret(body.clientSecret);
    } catch {
      setError(t("cardError"));
    } finally {
      setLoading(false);
    }
  }

  if (!stripe) return null; // NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY not set in this build

  if (!clientSecret) {
    return (
      <div style={{ marginTop: 18 }}>
        <button type="button" className={hasCard ? "btn btn-sm btn-ghost" : "btn btn-sm"} onClick={open} disabled={loading}>
          {loading ? t("cardLoading") : hasCard ? t("replaceCard") : t("addCard")}
        </button>
        {error && (
          <p className="err small" role="alert" style={{ marginTop: 8 }}>
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <Elements stripe={stripe} options={{ clientSecret, appearance: APPEARANCE, locale: stripeLocale(locale) }}>
      <CardForm onCancel={() => setClientSecret(null)} />
    </Elements>
  );
}

function CardForm({ onCancel }: { onCancel: () => void }) {
  const t = useTranslations("appSupport.settings.subscription");
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setSaving(true);
    setError(null);

    const { error: stripeError, setupIntent } = await stripe.confirmSetup({
      elements,
      redirect: "if_required",
      confirmParams: { return_url: `${window.location.origin}/dashboard/settings?tab=subscription` },
    });
    if (stripeError || !setupIntent) {
      // Stripe's own message is already in the patient's language (card declined, wrong CVC…).
      setError(stripeError?.message ?? t("cardError"));
      setSaving(false);
      return;
    }

    const res = await fetch("/api/billing/payment-method", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setupIntentId: setupIntent.id }),
    });
    if (!res.ok) {
      setError(t("cardError"));
      setSaving(false);
      return;
    }
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card-form" style={{ marginTop: 18 }}>
      <PaymentElement options={{ layout: "tabs" }} />
      {error && (
        <p className="err small" role="alert" style={{ marginTop: 10 }}>
          {error}
        </p>
      )}
      <div className="row-wrap" style={{ marginTop: 14 }}>
        <button type="submit" className="btn btn-sm" disabled={!stripe || saving}>
          {saving ? t("cardSaving") : t("cardSave")}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel} disabled={saving}>
          {t("cardCancel")}
        </button>
      </div>
      <p className="small faint" style={{ marginTop: 10 }}>
        {t("cardSecure")}
      </p>
    </form>
  );
}

/** Opens Stripe's Customer Portal: cancel, switch plan, update the card, invoices and receipts. */
export function ManageBillingButton() {
  const t = useTranslations("appSupport.settings.subscription");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function go() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const body = (await res.json()) as { url?: string; error?: string };
      if (res.status === 409 && body.error === "subscription_reset") {
        // The saved subscription no longer exists in Stripe and was cleared: show "no subscription".
        setError(t("subscriptionReset"));
        setLoading(false);
        router.refresh();
        return;
      }
      if (!res.ok || !body.url) throw new Error();
      window.location.assign(body.url);
    } catch {
      setError(t("portalError"));
      setLoading(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-sm btn-ghost" onClick={go} disabled={loading}>
        {loading ? t("portalOpening") : t("manageBilling")}
      </button>
      {error && (
        <p className="err small" role="alert" style={{ marginTop: 8, flexBasis: "100%" }}>
          {error}
        </p>
      )}
    </>
  );
}
