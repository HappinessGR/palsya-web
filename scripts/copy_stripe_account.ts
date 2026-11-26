/**
 * Copies Palsya's Stripe setup from the current Stripe account to a new one
 * (a separate account with its own login email). Run it again at any time: what
 * it already copied is reused, not duplicated.
 *
 *   1. In the NEW account (log in with its email), switch to test mode and copy
 *      the secret key from Developers → API keys.
 *   2. Add it to .env for this run only:   STRIPE_NEW_SECRET_KEY=sk_test_...
 *      (STRIPE_SECRET_KEY stays the current/old account's key.)
 *   3. npx tsx scripts/copy_stripe_account.ts            (test keys)
 *      npx tsx scripts/copy_stripe_account.ts --live     (live keys, later; asks first)
 *
 * What it copies, through the API:
 *   - the three plans (NEXT_PUBLIC_STRIPE_PRICE_APP / _GUIDED / _SUPPORTED): product + price
 *   - coupons and active promotion codes (not ones tied to a single customer)
 *   - the Customer Portal default settings (plan switching uses the new prices)
 *   - the webhook endpoint for the live site, with the same events
 *
 * It writes the new price ids and the webhook signing secret to
 * .stripe-new-account.env (gitignored), never to the terminal. Copy those into
 * .env and Railway, then remove STRIPE_NEW_SECRET_KEY from .env.
 *
 * Copy by hand in the dashboard (the API can't) — open the old account in one
 * browser profile and the new one in another (they use different emails):
 */
const DASHBOARD_CHECKLIST = [
  "Branding (Settings → Business → Branding): logo, icon, brand and accent colours",
  "Public details (Settings → Business → Public details): support email and phone, website, statement descriptor",
  "Customer emails (Settings → Billing → Subscriptions and emails / Customer emails): receipts, upcoming renewal and trial-ending reminders, failed-payment emails",
  "Revenue recovery (Billing → Revenue recovery): Smart Retries, retry schedule, what happens when all retries fail",
  "Payment methods (Settings → Payments → Payment methods): the same methods switched on",
  "Tax (Settings → Tax): registrations and default tax behaviour, if used",
  "Invoices (Settings → Billing → Invoice template): footer, memo, numbering",
];

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import Stripe from "stripe";

const API_VERSION = "2026-08-26.dahlia"; // same as lib/billing/stripe.ts
const WEBHOOK_URL = "https://palsya.up.railway.app/api/webhooks/stripe";
/** The events app/api/webhooks/stripe/route.ts handles. */
const WEBHOOK_EVENTS = [
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "customer.subscription.trial_will_end",
  "checkout.session.completed",
  "invoice.paid",
  "invoice.payment_failed",
  "setup_intent.succeeded",
];
const PLAN_ENV = ["NEXT_PUBLIC_STRIPE_PRICE_APP", "NEXT_PUBLIC_STRIPE_PRICE_GUIDED", "NEXT_PUBLIC_STRIPE_PRICE_SUPPORTED"] as const;
const OUT_FILE = path.resolve(".stripe-new-account.env");
const TAG = "copied_from";

const live = process.argv.includes("--live");
const prefix = live ? "sk_live_" : "sk_test_";
const oldKey = process.env.STRIPE_SECRET_KEY ?? "";
const newKey = process.env.STRIPE_NEW_SECRET_KEY ?? "";

function fail(message: string): never {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

if (!oldKey.startsWith(prefix)) fail(`STRIPE_SECRET_KEY (the current account) must be a ${prefix} key${live ? "" : " (use --live for live keys)"}.`);
if (!newKey.startsWith(prefix)) fail(`Set STRIPE_NEW_SECRET_KEY in .env to the NEW account's ${prefix} secret key.`);
if (oldKey === newKey) fail("STRIPE_NEW_SECRET_KEY is the same key as STRIPE_SECRET_KEY.");

const from = new Stripe(oldKey, { apiVersion: API_VERSION });
const to = new Stripe(newKey, { apiVersion: API_VERSION });

const summary: string[] = [];
const note = (line: string) => {
  summary.push(line);
  console.log(`  ${line}`);
};

// ─── Accounts ────────────────────────────────────────────────────────────
function describe(a: Stripe.Account): string {
  const name = a.business_profile?.name || a.settings?.dashboard?.display_name || "(no business name)";
  return `${name} <${a.email ?? "no email"}> ${a.id}`;
}

// ─── Products and prices ─────────────────────────────────────────────────
const productMap = new Map<string, string>(); // old product id → new
const priceMap = new Map<string, string>(); // old price id → new
let newProducts: Stripe.Product[] | null = null;
let newPrices: Stripe.Price[] | null = null;

async function allNewProducts() {
  if (!newProducts) {
    newProducts = [];
    for await (const p of to.products.list({ limit: 100 })) newProducts.push(p);
  }
  return newProducts;
}
async function allNewPrices() {
  if (!newPrices) {
    newPrices = [];
    for await (const p of to.prices.list({ limit: 100 })) newPrices.push(p);
  }
  return newPrices;
}

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : (v?.id ?? undefined));

async function copyProduct(oldId: string): Promise<string> {
  const known = productMap.get(oldId);
  if (known) return known;
  const existing = (await allNewProducts()).find((p) => p.metadata?.[TAG] === oldId);
  if (existing) {
    productMap.set(oldId, existing.id);
    note(`product "${existing.name}": already copied (${existing.id})`);
    return existing.id;
  }
  const p = await from.products.retrieve(oldId);
  const created = await to.products.create({
    name: p.name,
    active: p.active,
    description: p.description ?? undefined,
    images: p.images?.length ? p.images : undefined,
    tax_code: idOf(p.tax_code),
    unit_label: p.unit_label ?? undefined,
    url: p.url ?? undefined,
    statement_descriptor: p.statement_descriptor ?? undefined,
    metadata: { ...p.metadata, [TAG]: oldId },
  });
  newProducts?.push(created);
  productMap.set(oldId, created.id);
  note(`product "${created.name}": created (${created.id})`);
  return created.id;
}

async function copyPrice(oldId: string): Promise<string> {
  const known = priceMap.get(oldId);
  if (known) return known;
  const existing = (await allNewPrices()).find((p) => p.metadata?.[TAG] === oldId);
  if (existing) {
    priceMap.set(oldId, existing.id);
    note(`price ${oldId}: already copied (${existing.id})`);
    return existing.id;
  }
  const p = await from.prices.retrieve(oldId);
  if (p.billing_scheme !== "per_unit") fail(`Price ${oldId} is "${p.billing_scheme}"; only per-unit prices are copied. Recreate it by hand.`);
  const productId = await copyProduct(idOf(p.product)!);
  const created = await to.prices.create({
    product: productId,
    currency: p.currency,
    ...(p.unit_amount_decimal != null ? { unit_amount_decimal: p.unit_amount_decimal } : { unit_amount: p.unit_amount ?? 0 }),
    recurring: p.recurring
      ? { interval: p.recurring.interval, interval_count: p.recurring.interval_count, usage_type: p.recurring.usage_type }
      : undefined,
    tax_behavior: p.tax_behavior ?? undefined,
    nickname: p.nickname ?? undefined,
    lookup_key: p.lookup_key ?? undefined,
    active: p.active,
    metadata: { ...p.metadata, [TAG]: oldId },
  });
  newPrices?.push(created);
  priceMap.set(oldId, created.id);
  const amount = `${((p.unit_amount ?? 0) / 100).toFixed(2)} ${p.currency.toUpperCase()}`;
  const every = p.recurring ? ` every ${p.recurring.interval_count} ${p.recurring.interval}(s)` : "";
  note(`price ${amount}${every}: created (${created.id})`);

  // Keep the product's default price pointing at the copy, like the original.
  const oldProduct = await from.products.retrieve(idOf(p.product)!);
  if (idOf(oldProduct.default_price) === oldId) await to.products.update(productId, { default_price: created.id });
  return created.id;
}

// ─── Coupons and promotion codes ─────────────────────────────────────────
async function copyCoupons() {
  const now = Math.floor(Date.now() / 1000);
  for await (const c of from.coupons.list({ limit: 100, expand: ["data.applies_to"] })) {
    if (!c.valid) continue;
    const exists = await to.coupons.retrieve(c.id).then(
      () => true,
      () => false,
    );
    if (exists) {
      note(`coupon ${c.id}: already there`);
      continue;
    }
    const appliesTo = c.applies_to?.products?.length
      ? { products: await Promise.all(c.applies_to.products.map((id) => copyProduct(id))) }
      : undefined;
    await to.coupons.create({
      id: c.id,
      name: c.name ?? undefined,
      ...(c.percent_off != null ? { percent_off: c.percent_off } : { amount_off: c.amount_off ?? 0, currency: c.currency ?? undefined }),
      duration: c.duration,
      duration_in_months: c.duration_in_months ?? undefined,
      max_redemptions: c.max_redemptions ?? undefined,
      redeem_by: c.redeem_by && c.redeem_by > now ? c.redeem_by : undefined,
      applies_to: appliesTo,
      metadata: { ...c.metadata, [TAG]: c.id },
    });
    note(`coupon ${c.id}: created`);
  }

  for await (const pc of from.promotionCodes.list({ limit: 100, active: true })) {
    if (pc.customer) {
      note(`promotion code ${pc.code}: skipped (tied to one customer of the old account)`);
      continue;
    }
    const existing = await to.promotionCodes.list({ code: pc.code, limit: 1 });
    if (existing.data.length) {
      note(`promotion code ${pc.code}: already there`);
      continue;
    }
    const couponId = idOf(pc.promotion?.coupon);
    if (!couponId) {
      note(`promotion code ${pc.code}: skipped (no coupon)`);
      continue;
    }
    const r = pc.restrictions;
    await to.promotionCodes.create({
      promotion: { type: "coupon", coupon: couponId },
      code: pc.code,
      expires_at: pc.expires_at && pc.expires_at > Math.floor(Date.now() / 1000) ? pc.expires_at : undefined,
      max_redemptions: pc.max_redemptions ?? undefined,
      restrictions: {
        first_time_transaction: r.first_time_transaction,
        minimum_amount: r.minimum_amount ?? undefined,
        minimum_amount_currency: r.minimum_amount_currency ?? undefined,
      },
      metadata: { ...pc.metadata, [TAG]: pc.id },
    });
    note(`promotion code ${pc.code}: created`);
  }
}

// ─── Customer Portal ─────────────────────────────────────────────────────
async function copyPortal(): Promise<boolean> {
  const [oldCfg] = (await from.billingPortal.configurations.list({ is_default: true, limit: 1 })).data;
  if (!oldCfg) {
    note("customer portal: the old account has no saved portal settings, nothing to copy");
    return true;
  }
  const [newCfg] = (await to.billingPortal.configurations.list({ is_default: true, limit: 1 })).data;
  if (!newCfg) {
    note("customer portal: NOT copied. In the new account open Settings → Billing → Customer portal, press Save once, then run this script again.");
    return false;
  }
  const f = oldCfg.features;
  const products = f.subscription_update.products?.length
    ? await Promise.all(
        f.subscription_update.products.map(async (p) => ({
          product: await copyProduct(p.product),
          prices: await Promise.all(p.prices.map((id) => copyPrice(id))),
          adjustable_quantity: p.adjustable_quantity
            ? { enabled: p.adjustable_quantity.enabled, minimum: p.adjustable_quantity.minimum, maximum: p.adjustable_quantity.maximum ?? undefined }
            : undefined,
        })),
      )
    : undefined;
  await to.billingPortal.configurations.update(newCfg.id, {
    business_profile: {
      headline: oldCfg.business_profile.headline ?? "",
      privacy_policy_url: oldCfg.business_profile.privacy_policy_url ?? undefined,
      terms_of_service_url: oldCfg.business_profile.terms_of_service_url ?? undefined,
    },
    default_return_url: oldCfg.default_return_url ?? "",
    login_page: { enabled: oldCfg.login_page.enabled },
    features: {
      customer_update: { enabled: f.customer_update.enabled, allowed_updates: f.customer_update.allowed_updates },
      invoice_history: { enabled: f.invoice_history.enabled },
      payment_method_update: { enabled: f.payment_method_update.enabled },
      subscription_cancel: {
        enabled: f.subscription_cancel.enabled,
        mode: f.subscription_cancel.mode,
        proration_behavior: f.subscription_cancel.proration_behavior,
        cancellation_reason: {
          enabled: f.subscription_cancel.cancellation_reason.enabled,
          options: f.subscription_cancel.cancellation_reason.options,
        },
      },
      subscription_update: {
        enabled: f.subscription_update.enabled,
        default_allowed_updates: f.subscription_update.default_allowed_updates,
        proration_behavior: f.subscription_update.proration_behavior,
        billing_cycle_anchor: f.subscription_update.billing_cycle_anchor ?? undefined,
        trial_update_behavior: f.subscription_update.trial_update_behavior,
        schedule_at_period_end: f.subscription_update.schedule_at_period_end,
        ...(products ? { products } : {}),
      },
    },
  });
  note(`customer portal: settings copied onto the new default (${newCfg.id})`);
  return true;
}

// ─── Webhook ─────────────────────────────────────────────────────────────
async function copyWebhook(previousSecret: string | undefined): Promise<string | undefined> {
  const events = new Set(WEBHOOK_EVENTS);
  for await (const w of from.webhookEndpoints.list({ limit: 100 })) {
    if (!w.url.includes("/api/webhooks/stripe")) continue;
    for (const e of w.enabled_events) {
      if (!events.has(e)) {
        events.add(e);
        note(`webhook: the old endpoint also sends "${e}", copied too`);
      }
    }
  }
  const enabled = [...events] as Stripe.WebhookEndpointCreateParams.EnabledEvent[];

  for await (const w of to.webhookEndpoints.list({ limit: 100 })) {
    if (w.url !== WEBHOOK_URL) continue;
    await to.webhookEndpoints.update(w.id, { enabled_events: enabled, disabled: false });
    note(`webhook ${WEBHOOK_URL}: already there (${w.id}), events updated`);
    if (!previousSecret) {
      note("webhook: its signing secret can't be read back. Copy it from the new dashboard (Developers → Webhooks → the endpoint → Signing secret).");
    }
    return previousSecret;
  }
  const created = await to.webhookEndpoints.create({
    url: WEBHOOK_URL,
    enabled_events: enabled,
    api_version: API_VERSION,
    description: "Palsya: subscriptions, checkout, invoices, saved cards", // i18n-ignore -- Stripe dashboard label
  });
  note(`webhook ${WEBHOOK_URL}: created (${created.id}) with ${enabled.length} events`);
  return created.secret;
}

// ─── Output file ─────────────────────────────────────────────────────────
function readOut(): Record<string, string> {
  if (!fs.existsSync(OUT_FILE)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(OUT_FILE, "utf8")
      .split(/\r?\n/)
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
}

function writeOut(values: Record<string, string | undefined>, account: string) {
  const lines = [
    `# New Stripe account: ${account}`,
    `# Written by scripts/copy_stripe_account.ts on ${new Date().toISOString()}. Gitignored: never commit it.`,
    "# Copy these into .env and the Railway variables, together with the new account's",
    "# STRIPE_SECRET_KEY and NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (Developers → API keys), then redeploy.",
    ...Object.entries(values).map(([k, v]) => `${k}=${v ?? ""}`),
    "",
  ];
  fs.writeFileSync(OUT_FILE, lines.join("\n"), { mode: 0o600 });
}

// ─── Main ────────────────────────────────────────────────────────────────
async function main() {
  const [oldAcct, newAcct] = await Promise.all([from.accounts.retrieveCurrent(), to.accounts.retrieveCurrent()]);
  console.log(`\nFrom (current): ${describe(oldAcct)}`);
  console.log(`To   (new):     ${describe(newAcct)}`);
  if (oldAcct.id === newAcct.id) fail("Both keys belong to the same Stripe account. STRIPE_NEW_SECRET_KEY must be from the new account.");
  if (live) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question("\nThis copies into the LIVE new account. Type 'copy' to continue: ");
    rl.close();
    if (answer.trim() !== "copy") fail("Stopped.");
  }

  console.log("\nPlans");
  const out: Record<string, string | undefined> = {};
  for (const env of PLAN_ENV) {
    const oldPrice = process.env[env];
    if (!oldPrice?.startsWith("price_")) fail(`${env} is not set in .env.`);
    out[env] = await copyPrice(oldPrice);
  }

  console.log("\nCoupons and promotion codes");
  await copyCoupons();

  console.log("\nCustomer portal");
  const portalDone = await copyPortal();

  console.log("\nWebhook");
  const previous = readOut().STRIPE_WEBHOOK_SECRET || undefined;
  out.STRIPE_WEBHOOK_SECRET = await copyWebhook(previous);

  writeOut(out, describe(newAcct));
  console.log(`\nNew price ids and the webhook secret are in ${path.basename(OUT_FILE)} (not shown here).`);

  console.log("\nStill to do by hand in the new account's dashboard:");
  for (const item of DASHBOARD_CHECKLIST) console.log(`  [ ] ${item}`);
  if (!portalDone) console.log("  [ ] Customer portal: press Save once, then run this script again");
  console.log("  [ ] Old account: disable its webhook endpoint for the Palsya site once the switch is done");
  console.log(`\nDone: ${summary.length} steps.`);
}

main().catch((e) => {
  // Stripe errors carry the request, not the key; print the message only.
  fail(e instanceof Error ? e.message : String(e));
});
