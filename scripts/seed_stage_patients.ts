/**
 * Creates five test patients, one placed in each recovery stage (1-5), so every
 * stage of the programme can be tested by hand.
 *
 *   npx tsx scripts/seed_stage_patients.ts
 *
 * - Development Clerk instance only (refuses an sk_live_ key).
 * - Accounts: palsya-demo-stage{1..5}+clerk_test@example.com ("+clerk_test"
 *   emails accept the verification code 424242 in development).
 * - Each account gets a finished onboarding: assessment answers that the real
 *   algorithm (src/lib/assessment.ts) places in that stage, the phase
 *   assignment, default preferences and the consents.
 * - Access comes from a local subscriptions row (status "active") with
 *   placeholder Stripe ids: nothing is created in Stripe, so the billing
 *   actions in Settings do not work for these accounts.
 * - Safe to run again: it sets a fresh password and leaves existing data alone.
 * - Prints the passwords once; they are not stored anywhere else.
 */
import "dotenv/config";
import crypto from "node:crypto";
import { createClerkClient } from "@clerk/backend";
import { neon } from "@neondatabase/serverless";
import { createTranslator } from "next-intl";
import {
  assignPhase,
  flagKey,
  isBlocked,
  reasonKey,
  reasonValues,
  type Answers,
} from "../src/lib/assessment";
import assessmentEn from "../locales/en/assessment.json";

if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_")) {
  console.error(
    "Refusing to run: CLERK_SECRET_KEY is not a development (sk_test_) key.",
  );
  process.exit(2);
}

const sql = neon(process.env.DATABASE_URL!);
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

const CONSENT_POLICY_VERSION = "2026-09-23"; // same as app/onboarding/actions.ts
const translator = createTranslator({
  locale: "en",
  messages: { assessment: assessmentEn },
});
const tEn = (key: string, values?: Record<string, string | number>) =>
  (
    translator as unknown as (
      k: string,
      v?: Record<string, string | number>,
    ) => string
  )("assessment." + key, values);

// Upper, lower, digit and symbol so it passes src/lib/password-policy.ts.
const newPassword = () =>
  `Demo-${crypto.randomBytes(9).toString("base64url")}-7a!`;

const daysAgo = (n: number) =>
  new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

const base: Answers = {
  diagnosis: "bells",
  side: "left",
  progression: "sudden",
  medical: "steroids",
  eyeSymptoms: ["dryness"],
  eyeCare: ["drops", "ointment"],
  synkinesis: "none",
  tightness: "none",
  otherSymptoms: ["none"],
  impact: ["drinking", "social"],
  treatment: ["none"],
  perDay: "2",
};

/** Days since onset and movement answers that the algorithm places in each stage. */
const PATIENTS: { stage: number; answers: Answers }[] = [
  {
    stage: 1,
    answers: {
      ...base,
      onsetDate: daysAgo(6),
      eyeClosure: "partial",
      moveBrow: "none",
      moveEye: "none",
      moveMouth: "none",
    },
  },
  {
    stage: 2,
    answers: {
      ...base,
      onsetDate: daysAgo(10),
      eyeClosure: "partial",
      moveBrow: "none",
      moveEye: "flicker",
      moveMouth: "flicker",
    },
  },
  {
    stage: 3,
    answers: {
      ...base,
      onsetDate: daysAgo(30),
      eyeClosure: "almost",
      moveBrow: "flicker",
      moveEye: "partial",
      moveMouth: "partial",
      synkinesis: "occasional",
      tightness: "mild",
    },
  },
  {
    stage: 4,
    answers: {
      ...base,
      onsetDate: daysAgo(75),
      eyeClosure: "almost",
      moveBrow: "partial",
      moveEye: "near",
      moveMouth: "near",
      synkinesis: "occasional",
      tightness: "mild",
    },
  },
  {
    stage: 5,
    answers: {
      ...base,
      onsetDate: daysAgo(300),
      eyeClosure: "full",
      eyeSymptoms: ["none"],
      eyeCare: undefined,
      moveBrow: "near",
      moveEye: "near",
      moveMouth: "near",
      impact: ["none"],
    },
  },
];

const priceId =
  process.env.NEXT_PUBLIC_STRIPE_PRICE_APP || "price_seed_placeholder";
const results: Record<string, string | number>[] = [];

async function main() {
  for (const { stage, answers } of PATIENTS) {
    const result = assignPhase(answers);
    if (result.stage !== stage || isBlocked(result.flags)) {
      throw new Error(
        `Stage ${stage} answers gave stage ${result.stage} (blocked: ${isBlocked(result.flags)})`,
      );
    }

    const email = `palsya-demo-stage${stage}+clerk_test@example.com`;
    const fullName = `Demo Stage ${stage}`;
    const password = newPassword();

    let {
      data: [user],
    } = await clerk.users.getUserList({ emailAddress: [email], limit: 1 });
    if (user) {
      await clerk.users.updateUser(user.id, {
        password,
        skipPasswordChecks: true,
        signOutOfOtherSessions: true,
      });
    } else {
      user = await clerk.users.createUser({
        emailAddress: [email],
        password,
        firstName: "Demo",
        lastName: `Stage ${stage}`,
        skipPasswordChecks: true,
        publicMetadata: { role: "patient", invitedVia: null },
      });
    }

    const [row] = await sql`
    insert into users (clerk_user_id, email, full_name, role, status, email_verified_at)
    values (${user.id}, ${email}, ${fullName}, 'patient', 'active', now())
    on conflict (clerk_user_id) do update set status = 'active', updated_at = now()
    returning id, role`;
    if (row.role !== "patient")
      throw new Error(`${email} already exists with role ${row.role}`);

    const [profile] = await sql`
    insert into patient_profiles (user_id, onset_date, phase, preferred_language, consult_language)
    values (${row.id}, ${answers.onsetDate as string}, ${stage}, 'en', 'en')
    on conflict (user_id) do update set updated_at = now()
    returning id`;

    const [existing] =
      await sql`select id from phase_assignments where patient_profile_id = ${profile.id} limit 1`;
    if (!existing) {
      const [assessment] = await sql`
      insert into assessment_responses (patient_profile_id, answers)
      values (${profile.id}, ${JSON.stringify(answers)}::jsonb)
      returning id`;

      for (const f of result.flags) {
        await sql`
        insert into safety_flags (assessment_response_id, level, flag_id, title, body)
        values (${assessment.id}, ${f.level}, ${f.id}, ${tEn(flagKey(f) + ".title")}, ${tEn(flagKey(f) + ".body", f.values)})`;
      }

      const reasons = result.reasons.map((r) => ({
        key: typeof r === "string" ? r : r.key,
        values: reasonValues(r) ?? {},
        text: tEn(reasonKey(r), reasonValues(r)),
      }));
      await sql`
      insert into phase_assignments (patient_profile_id, assessment_response_id, stage, source, confidence, needs_review, reasons)
      values (${profile.id}, ${assessment.id}, ${stage}, 'assessment', ${result.confidence}, ${result.needsReview}, ${JSON.stringify(reasons)}::jsonb)`;

      await sql`update patient_profiles set phase = ${stage}, onset_date = ${answers.onsetDate as string}, updated_at = now() where id = ${profile.id}`;
    }

    await sql`
    insert into patient_preferences (patient_profile_id, reminder_time)
    values (${profile.id}, '09:00')
    on conflict (patient_profile_id) do nothing`;

    const [consent] =
      await sql`select id from consent_records where user_id = ${row.id} limit 1`;
    if (!consent) {
      for (const [type, granted] of [
        ["data_processing", true],
        ["terms_of_service", true],
        ["photo_storage_analysis", true],
        ["photo_keep", false],
        ["clinician_share", true],
        ["research_opt_in", false],
        ["marketing", false],
      ] as const) {
        await sql`
        insert into consent_records (user_id, consent_type, policy_version, granted)
        values (${row.id}, ${type}, ${CONSENT_POLICY_VERSION}, ${granted})`;
      }
    }

    // Placeholder Stripe ids: gives access without creating anything in Stripe.
    await sql`
    insert into subscriptions (clerk_user_id, stripe_customer_id, stripe_subscription_id, price_id, status, current_period_end)
    values (${user.id}, ${"cus_seed_stage" + stage}, ${"sub_seed_stage" + stage}, ${priceId}, 'active', now() + interval '1 year')
    on conflict (clerk_user_id) do nothing`;

    results.push({
      stage,
      email,
      password,
      review: result.needsReview ? "needs review" : "",
    });
  }

  console.table(results);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
