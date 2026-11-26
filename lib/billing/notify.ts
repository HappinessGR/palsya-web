import "server-only";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { subscriptions } from "../../src/db/schema/subscriptions";
import { sendEmail } from "../email/mailer";
import { paymentFailedEmail, trialEndingEmail } from "../email/templates";
import { money } from "../../app/lib/content";
import { isLocale, defaultLocale } from "../../i18n/config";
import { planForPrice } from "./trial-subscription.service";
import { appUrl } from "./stripe";

/** The patient behind a Stripe subscription: email, first name, language, and our billing row. */
async function recipientFor(stripeSubscriptionId: string) {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.stripeSubscriptionId, stripeSubscriptionId));
  if (!sub) return null;
  const user = await db.query.users.findFirst({ where: { clerkUserId: sub.clerkUserId }, with: { patientProfile: true } });
  if (!user || user.deletedAt || !user.email) return null;
  const language = user.patientProfile?.preferredLanguage;
  const locale = isLocale(language) ? language : defaultLocale;
  const name = user.fullName?.split(" ")[0] || user.fullName || "";
  return { sub, email: user.email, name, locale };
}

/** "Your free trial ends on …" (Stripe sends trial_will_end about 3 days before). */
export async function sendTrialEndingEmail(stripeSubscriptionId: string): Promise<void> {
  const r = await recipientFor(stripeSubscriptionId);
  if (!r || r.sub.status !== "trialing" || !r.sub.trialEnd) return;
  const plan = planForPrice(r.sub.priceId);
  const card = r.sub.cardLast4 ? { brand: r.sub.cardBrand ?? "card", last4: r.sub.cardLast4 } : null;
  await sendEmail(
    await trialEndingEmail(r.email, r.locale, {
      name: r.name,
      trialEnd: r.sub.trialEnd,
      card,
      price: plan ? money(plan.price, r.locale) : null,
      url: `${appUrl()}/dashboard/settings?tab=subscription`,
    }),
  );
}

/** "Your payment didn't go through" — links to /pricing, where an overdue patient can update their card. */
export async function sendPaymentFailedEmail(stripeSubscriptionId: string): Promise<void> {
  const r = await recipientFor(stripeSubscriptionId);
  if (!r) return;
  await sendEmail(await paymentFailedEmail(r.email, r.locale, { name: r.name, url: `${appUrl()}/pricing?reason=payment_failed` }));
}
