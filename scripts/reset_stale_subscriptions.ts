/**
 * Finds subscriptions whose Stripe customer doesn't exist in the CURRENT Stripe
 * account (STRIPE_SECRET_KEY), for example after moving to a new Stripe account
 * with scripts/copy_stripe_account.ts. Those patients get "couldn't open
 * billing" because Stripe answers "No such customer".
 *
 *   npx tsx scripts/reset_stale_subscriptions.ts                  dry run: list only
 *   npx tsx scripts/reset_stale_subscriptions.ts --apply          delete the stale rows
 *   npx tsx scripts/reset_stale_subscriptions.ts --include-seed   also include cus_seed_* rows
 *
 * A patient whose row is deleted has no subscription: the app sends them to
 * the pricing page, where they start a new trial in the current Stripe account.
 * The app does the same on its own when such a patient opens billing
 * (lib/billing/trial-subscription.service.ts).
 *
 * - Refuses to run with a live (sk_live_) Stripe key.
 * - Skips the seed/demo patients (cus_seed_*, from seed_stage_patients.ts) unless
 *   --include-seed: their fake "active" rows are what keep demo logins working.
 * - DATABASE_URL is the database it changes. Check which one before --apply.
 */
import "dotenv/config";
import Stripe from "stripe";
import { neon } from "@neondatabase/serverless";

const key = process.env.STRIPE_SECRET_KEY;
if (!key?.startsWith("sk_test_")) {
  console.error("Refusing to run: STRIPE_SECRET_KEY must be a test (sk_test_) key.");
  process.exit(2);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set.");
  process.exit(2);
}

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const includeSeed = args.includes("--include-seed");

const sql = neon(process.env.DATABASE_URL);
const stripe = new Stripe(key, { apiVersion: "2026-08-26.dahlia" });

type Row = { id: string; clerk_user_id: string; stripe_customer_id: string; status: string; email: string | null };

async function main() {
  const rows = (await sql`
    select s.id, s.clerk_user_id, s.stripe_customer_id, s.status, u.email
    from subscriptions s
    left join users u on u.clerk_user_id = s.clerk_user_id
    order by s.updated_at desc
  `) as Row[];

  const stale: Row[] = [];
  let skippedSeed = 0;
  for (const r of rows) {
    const isSeed = r.stripe_customer_id.startsWith("cus_seed_");
    if (isSeed && !includeSeed) {
      skippedSeed++;
      continue;
    }
    let missing = isSeed; // fake ids never exist in Stripe
    if (!isSeed) {
      try {
        const c = await stripe.customers.retrieve(r.stripe_customer_id);
        missing = !!c.deleted;
      } catch (err) {
        if ((err as { code?: string }).code !== "resource_missing") throw err;
        missing = true;
      }
    }
    if (missing) stale.push(r);
  }

  console.log(`${rows.length} subscription rows checked, ${skippedSeed} seed rows skipped.`);
  if (stale.length === 0) {
    console.log("No stale subscriptions. Nothing to do.");
    return;
  }
  console.log(`${stale.length} rows point to a Stripe customer that isn't in this account:`);
  for (const r of stale) {
    console.log(`  ${r.email ?? r.clerk_user_id}  ${r.status}  ${r.stripe_customer_id}`);
  }

  if (!apply) {
    console.log("\nDry run: nothing deleted. Run again with --apply to delete these rows.");
    return;
  }

  for (const r of stale) {
    await sql`delete from subscriptions where id = ${r.id}`;
  }
  console.log(`\nDeleted ${stale.length} rows. These patients will be asked to choose a plan and start a new trial.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
