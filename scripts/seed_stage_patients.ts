/**
 * Creates five test patients across recovery stages 1-3 (one in stage 1, two
 * each in stages 2 and 3), so the programme can be tested by hand.
 *
 *   npx tsx scripts/seed_stage_patients.ts [--reset-passwords]
 *
 * - Development Clerk instance only (refuses an sk_live_ key).
 * - Accounts: palsya-demo-<id>+clerk_test@example.com for the ids in PATIENTS
 *   ("+clerk_test" emails accept the verification code 424242 in development).
 * - Each account gets a finished onboarding: assessment answers that the real
 *   algorithm (src/lib/assessment.ts) places in that stage, the phase
 *   assignment, default preferences and the consents.
 * - Access comes from a local subscriptions row (status "active") with
 *   placeholder Stripe ids: nothing is created in Stripe, so the billing
 *   actions in Settings do not work for these accounts.
 * - Accounts listed in RETIRED (earlier versions of this script) are deleted,
 *   from Clerk and from the database.
 * - Safe to run again: existing accounts keep their data and their password,
 *   unless --reset-passwords is given.
 * - Prints new passwords once; they are not stored anywhere else.
 */
import "dotenv/config";
import crypto from "node:crypto";
import { createClerkClient } from "@clerk/backend";
import { neon } from "@neondatabase/serverless";
import { createTranslator } from "next-intl";
import { assignPhase, flagKey, isBlocked, reasonKey, reasonValues, type Answers } from "../src/lib/assessment";
import assessmentEn from "../locales/en/assessment.json";

if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_")) {
  console.error("Refusing to run: CLERK_SECRET_KEY is not a development (sk_test_) key.");
  process.exit(2);
}

const resetPasswords = process.argv.includes("--reset-passwords");
const sql = neon(process.env.DATABASE_URL!);
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const emailFor = (id: string) => `palsya-demo-${id}+clerk_test@example.com`;

const CONSENT_POLICY_VERSION = "2026-09-23"; // same as app/onboarding/actions.ts
const translator = createTranslator({ locale: "en", messages: { assessment: assessmentEn } });
const tEn = (key: string, values?: Record<string, string | number>) =>
  (translator as unknown as (k: string, v?: Record<string, string | number>) => string)("assessment." + key, values);

// Upper, lower, digit and symbol so it passes src/lib/password-policy.ts.
const newPassword = () => `Demo-${crypto.randomBytes(9).toString("base64url")}-7a!`;

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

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
const PATIENTS: { id: string; name: string; stage: number; answers: Answers }[] = [
  {
    id: "stage1",
    name: "Stage 1",
    stage: 1,
    answers: { ...base, onsetDate: daysAgo(6), eyeClosure: "partial", moveBrow: "none", moveEye: "none", moveMouth: "none" },
  },
  {
    id: "stage2",
    name: "Stage 2",
    stage: 2,
    answers: { ...base, onsetDate: daysAgo(10), eyeClosure: "partial", moveBrow: "none", moveEye: "flicker", moveMouth: "flicker" },
  },
  {
    id: "stage3",
    name: "Stage 3",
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
    id: "stage2b",
    name: "Stage 2B",
    stage: 2,
    answers: { ...base, side: "right", onsetDate: daysAgo(12), eyeClosure: "almost", moveBrow: "flicker", moveEye: "flicker", moveMouth: "none" },
  },
  {
    id: "stage3b",
    name: "Stage 3B",
    stage: 3,
    answers: {
      ...base,
      side: "right",
      onsetDate: daysAgo(60),
      eyeClosure: "almost",
      moveBrow: "partial",
      moveEye: "partial",
      moveMouth: "flicker",
      synkinesis: "occasional",
      tightness: "mild",
    },
  },
];

/** Test accounts created by earlier versions of this script that are no longer wanted. */
const RETIRED = ["stage4", "stage5"];

const priceId = process.env.NEXT_PUBLIC_STRIPE_PRICE_APP || "price_seed_placeholder";

/** Deletes one retired test account: the Clerk user, then its database rows. */
async function removeAccount(id: string): Promise<string> {
  const email = emailFor(id);
  const {
    data: [user],
  } = await clerk.users.getUserList({ emailAddress: [email], limit: 1 });
  const rows = await sql`select id, role, clerk_user_id from users where email = ${email}`;
  if (rows.some((r) => r.role !== "patient")) throw new Error(`${email} is not a patient; refusing to delete it`);
  if (!user && !rows.length) return "not found";

  if (user) await clerk.users.deleteUser(user.id);
  for (const clerkId of new Set([user?.id, ...rows.map((r) => r.clerk_user_id as string)].filter(Boolean))) {
    await sql`delete from subscriptions where clerk_user_id = ${clerkId as string}`;
  }
  // Profile, assessment, phase, preference and consent rows go with the user (ON DELETE CASCADE).
  await sql`delete from users where email = ${email} and role = 'patient'`;
  return "deleted";
}

async function main() {
  const results: Record<string, string | number>[] = [];

  for (const id of RETIRED) {
    results.push({ stage: "", email: emailFor(id), password: "", note: `retired: ${await removeAccount(id)}` });
  }

  for (const { id, name, stage, answers } of PATIENTS) {
    const result = assignPhase(answers);
    if (result.stage !== stage || isBlocked(result.flags)) {
      throw new Error(`${id}: answers gave stage ${result.stage} (blocked: ${isBlocked(result.flags)})`);
    }

    const email = emailFor(id);
    const fullName = `Demo ${name}`;
    let password = "(unchanged)";

    let {
      data: [user],
    } = await clerk.users.getUserList({ emailAddress: [email], limit: 1 });
    if (!user) {
      password = newPassword();
      user = await clerk.users.createUser({
        emailAddress: [email],
        password,
        firstName: "Demo",
        lastName: name,
        skipPasswordChecks: true,
        publicMetadata: { role: "patient", invitedVia: null },
      });
    } else if (resetPasswords) {
      password = newPassword();
      await clerk.users.updateUser(user.id, { password, skipPasswordChecks: true, signOutOfOtherSessions: true });
    }

    const [row] = await sql`
      insert into users (clerk_user_id, email, full_name, role, status, email_verified_at)
      values (${user.id}, ${email}, ${fullName}, 'patient', 'active', now())
      on conflict (clerk_user_id) do update set status = 'active', updated_at = now()
      returning id, role`;
    if (row.role !== "patient") throw new Error(`${email} already exists with role ${row.role}`);

    const [profile] = await sql`
      insert into patient_profiles (user_id, onset_date, phase, preferred_language, consult_language)
      values (${row.id}, ${answers.onsetDate as string}, ${stage}, 'en', 'en')
      on conflict (user_id) do update set updated_at = now()
      returning id`;

    const [existing] = await sql`select id from phase_assignments where patient_profile_id = ${profile.id} limit 1`;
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

    const [consent] = await sql`select id from consent_records where user_id = ${row.id} limit 1`;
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
      values (${user.id}, ${"cus_seed_" + id}, ${"sub_seed_" + id}, ${priceId}, 'active', now() + interval '1 year')
      on conflict (clerk_user_id) do nothing`;

    results.push({ stage, email, password, note: result.needsReview ? "needs review" : "" });
  }

  console.table(results);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
