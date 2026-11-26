/**
 * A test patient with a REAL Stripe test-mode trial, for trying the billing
 * flow end to end without a real card and without waiting a week.
 *
 *   npx tsx scripts/seed_billing_test_patient.ts                 create (or show) the patient: 7-day trial, no card
 *   npx tsx scripts/seed_billing_test_patient.ts --with-card     same, with Stripe's test Visa (4242…) on file
 *   npx tsx scripts/seed_billing_test_patient.ts --reset         start a fresh trial (new Stripe customer + clock)
 *   npx tsx scripts/seed_billing_test_patient.ts --advance-days 4   move this patient's Stripe clock forward
 *
 * - Refuses to run unless BOTH Clerk and Stripe use test keys (sk_test_).
 * - Account: palsya-billing-test+clerk_test@example.com (verification code 424242).
 *   Onboarding is finished (stage 2), so the dashboard opens straight away.
 * - The Stripe customer lives on a "test clock": --advance-days moves only this
 *   customer's time. Day 4 → Stripe sends trial_will_end (the reminder email);
 *   day 8 → the trial ends: charged if a card is on file, cancelled if not.
 * - Webhooks reach your local app only with the Stripe CLI running:
 *     stripe listen --forward-to localhost:3000/api/webhooks/stripe
 *   This script also copies the subscription into the database itself, so
 *   the app shows the right state even without webhooks (but no emails).
 * - Test cards for the form in Settings → Subscription: 4242 4242 4242 4242
 *   (works), 4000 0025 0000 3155 (3-D Secure), 4000 0000 0000 0341 (saves,
 *   then the day-8 charge fails). Any future date, any CVC.
 */
import "dotenv/config";
import crypto from "node:crypto";
import Stripe from "stripe";
import { createClerkClient } from "@clerk/backend";
import { neon } from "@neondatabase/serverless";
import { assignPhase, type Answers } from "../src/lib/assessment";

if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_") || !process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_")) {
  console.error("Refusing to run: CLERK_SECRET_KEY and STRIPE_SECRET_KEY must both be test (sk_test_) keys.");
  process.exit(2);
}
const priceId = process.env.NEXT_PUBLIC_STRIPE_PRICE_GUIDED;
if (!priceId) {
  console.error("NEXT_PUBLIC_STRIPE_PRICE_GUIDED is not set.");
  process.exit(2);
}

const args = process.argv.slice(2);
const withCard = args.includes("--with-card");
const reset = args.includes("--reset");
const advanceIdx = args.indexOf("--advance-days");
const advanceDays = advanceIdx >= 0 ? Number(args[advanceIdx + 1]) : 0;

const sql = neon(process.env.DATABASE_URL!);
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: "2026-08-26.dahlia" });

const EMAIL = "palsya-billing-test+clerk_test@example.com";
const CONSENT_POLICY_VERSION = "2026-09-23"; // same as app/onboarding/actions.ts
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const answers: Answers = {
  diagnosis: "bells",
  side: "left",
  progression: "sudden",
  medical: "steroids",
  eyeSymptoms: ["dryness"],
  eyeCare: ["drops"],
  synkinesis: "none",
  tightness: "none",
  otherSymptoms: ["none"],
  impact: ["drinking"],
  treatment: ["none"],
  perDay: "2",
  onsetDate: daysAgo(10),
  eyeClosure: "partial",
  moveBrow: "none",
  moveEye: "flicker",
  moveMouth: "flicker",
};

/** Clerk user + database rows with a finished onboarding. Returns the Clerk id and a new password, if one was set. */
async function ensurePatient(): Promise<{ clerkId: string; password: string | null }> {
  let {
    data: [user],
  } = await clerk.users.getUserList({ emailAddress: [EMAIL], limit: 1 });
  let password: string | null = null;
  if (!user) {
    password = `Test-${crypto.randomBytes(9).toString("base64url")}-7a!`;
    user = await clerk.users.createUser({
      emailAddress: [EMAIL],
      password,
      firstName: "Billing",
      lastName: "Test",
      skipPasswordChecks: true,
      publicMetadata: { role: "patient", invitedVia: null },
    });
  }

  const [row] = await sql`
    insert into users (clerk_user_id, email, full_name, role, status, email_verified_at)
    values (${user.id}, ${EMAIL}, 'Billing Test', 'patient', 'active', now())
    on conflict (clerk_user_id) do update set status = 'active', updated_at = now()
    returning id, role`;
  if (row.role !== "patient") throw new Error(`${EMAIL} exists with role ${row.role}`);

  const result = assignPhase(answers);
  const [profile] = await sql`
    insert into patient_profiles (user_id, onset_date, phase, preferred_language, consult_language)
    values (${row.id}, ${answers.onsetDate as string}, ${result.stage}, 'en', 'en')
    on conflict (user_id) do update set updated_at = now()
    returning id`;

  const [existing] = await sql`select id from phase_assignments where patient_profile_id = ${profile.id} limit 1`;
  if (!existing) {
    const [assessment] = await sql`
      insert into assessment_responses (patient_profile_id, answers)
      values (${profile.id}, ${JSON.stringify(answers)}::jsonb) returning id`;
    const reasons = result.reasons.map((r) => (typeof r === "string" ? { key: r, values: {} } : r));
    await sql`
      insert into phase_assignments (patient_profile_id, assessment_response_id, stage, source, confidence, needs_review, reasons)
      values (${profile.id}, ${assessment.id}, ${result.stage}, 'assessment', ${result.confidence}, false, ${JSON.stringify(reasons)}::jsonb)`;
  }
  await sql`insert into patient_preferences (patient_profile_id, reminder_time) values (${profile.id}, '09:00') on conflict (patient_profile_id) do nothing`;
  const [consent] = await sql`select id from consent_records where user_id = ${row.id} limit 1`;
  if (!consent) {
    for (const [type, granted] of [
      ["data_processing", true],
      ["terms_of_service", true],
      ["photo_storage_analysis", true],
      ["clinician_share", true],
      ["marketing", false],
    ] as const) {
      await sql`
        insert into consent_records (user_id, consent_type, policy_version, granted)
        values (${row.id}, ${type}, ${CONSENT_POLICY_VERSION}, ${granted})`;
    }
  }
  return { clerkId: user.id, password };
}

/** Same as lib/billing/sync.ts, inlined because that module is server-only. */
async function syncRow(clerkId: string, subscriptionId: string) {
  const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ["default_payment_method"] });
  const pm = sub.default_payment_method as Stripe.PaymentMethod | null;
  const item = sub.items.data[0];
  await sql`
    insert into subscriptions (clerk_user_id, stripe_customer_id, stripe_subscription_id, price_id, status, trial_end,
      current_period_end, cancel_at_period_end, card_brand, card_last4, updated_at)
    values (${clerkId}, ${sub.customer as string}, ${sub.id}, ${item.price.id}, ${sub.status},
      ${sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null},
      ${new Date(item.current_period_end * 1000).toISOString()}, ${sub.cancel_at_period_end},
      ${pm?.card?.brand ?? null}, ${pm?.card?.last4 ?? null}, now())
    on conflict (clerk_user_id) do update set
      stripe_customer_id = excluded.stripe_customer_id, stripe_subscription_id = excluded.stripe_subscription_id,
      price_id = excluded.price_id, status = excluded.status, trial_end = excluded.trial_end,
      current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end,
      card_brand = excluded.card_brand, card_last4 = excluded.card_last4, updated_at = now()`;
  return sub;
}

async function waitForClock(id: string) {
  for (let i = 0; i < 60; i++) {
    const clock = await stripe.testHelpers.testClocks.retrieve(id);
    if (clock.status === "ready") return clock;
    if (clock.status === "internal_failure") throw new Error("Stripe test clock failed");
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Stripe test clock did not finish advancing in 2 minutes");
}

async function main() {
  const { clerkId, password } = await ensurePatient();
  const [row] = await sql`select stripe_customer_id, stripe_subscription_id from subscriptions where clerk_user_id = ${clerkId}`;
  const isReal = row && String(row.stripe_customer_id).startsWith("cus_") && !String(row.stripe_customer_id).startsWith("cus_seed_");

  if (advanceDays > 0) {
    if (!isReal) throw new Error("No Stripe trial yet — run the script without --advance-days first.");
    const customer = (await stripe.customers.retrieve(row.stripe_customer_id as string)) as Stripe.Customer;
    const clockId = typeof customer.test_clock === "string" ? customer.test_clock : customer.test_clock?.id;
    if (!clockId) throw new Error("This customer is not on a test clock; run with --reset.");
    const clock = await stripe.testHelpers.testClocks.retrieve(clockId);
    const target = clock.frozen_time + advanceDays * 86_400;
    await stripe.testHelpers.testClocks.advance(clockId, { frozen_time: target });
    const done = await waitForClock(clockId);
    const sub = await syncRow(clerkId, row.stripe_subscription_id as string);
    console.log(`Clock now at ${new Date(done.frozen_time * 1000).toISOString()} — subscription status: ${sub.status}`);
    return;
  }

  if (isReal && !reset) {
    const sub = await syncRow(clerkId, row.stripe_subscription_id as string);
    if (withCard && !sub.default_payment_method) {
      await attachTestCard(sub.customer as string, sub.id);
      await syncRow(clerkId, sub.id);
    }
    report(password, sub.id);
    return;
  }

  // Fresh trial on its own test clock, starting now.
  const clock = await stripe.testHelpers.testClocks.create({
    frozen_time: Math.floor(Date.now() / 1000),
    name: "Palsya billing test patient",
  });
  const customer = await stripe.customers.create({
    email: EMAIL,
    name: "Billing Test",
    metadata: { clerkUserId: clerkId },
    test_clock: clock.id,
  });
  const sub = await stripe.subscriptions.create({
    customer: customer.id,
    items: [{ price: priceId! }],
    trial_period_days: 7,
    trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
    payment_settings: { save_default_payment_method: "on_subscription" },
    metadata: { clerkUserId: clerkId },
  });
  if (withCard) await attachTestCard(customer.id, sub.id);
  await syncRow(clerkId, sub.id);
  report(password, sub.id);
}

async function attachTestCard(customerId: string, subscriptionId: string) {
  const pm = await stripe.paymentMethods.attach("pm_card_visa", { customer: customerId });
  await stripe.customers.update(customerId, { invoice_settings: { default_payment_method: pm.id } });
  await stripe.subscriptions.update(subscriptionId, { default_payment_method: pm.id });
}

function report(password: string | null, subscriptionId: string) {
  console.table([{ email: EMAIL, password: password ?? "(unchanged — reset it in Clerk if needed)", subscription: subscriptionId }]);
  console.log("Next: sign in, open Settings → Subscription. Then try --advance-days 4 and --advance-days 4 again.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
