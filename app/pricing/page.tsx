import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { SiteHeader } from "../components/SiteHeader";
import { Footer } from "../components/Footer";
import { Icon } from "../components/Icon";
import { extras, money, plans, type Plan } from "../lib/content";
import { FaqAnswer } from "../components/FaqAnswer";
import { PageBand } from "../components/PageBand";
import { findFaqItem } from "../lib/faq";
import {
  createPortalSession,
  createResubscribeCheckoutSession,
  getBillingStatus,
} from "../../lib/billing/trial-subscription.service";
import { startTrialForSignedInPatient } from "../../lib/billing/start-trial";
import { pageMetadata } from "../../i18n/metadata";
import { authorizeAction } from "../../src/lib/authz";
import { locales, type Locale } from "../../i18n/config";

export function generateMetadata() {
  return pageMetadata("pricing.meta");
}

type BillingStatus = Awaited<ReturnType<typeof getBillingStatus>>;

async function startCheckoutAction(formData: FormData) {
  "use server";
  const priceId = formData.get("priceId") as string;
  // Only patients buy plans; staff are sent back to their own dashboard.
  const authz = await authorizeAction("self:billing");
  if (!authz.ok) redirect(authz.error === "not_signed_in" ? "/sign-in" : "/me");

  let url: string | null = null;
  try {
    ({ url } = await createResubscribeCheckoutSession(authz.actor.clerkUserId, priceId));
  } catch (err) {
    // Already has a live subscription (e.g. a second tab): send them to it.
    if (err instanceof Error && err.message === "already_subscribed") redirect("/dashboard");
    throw err;
  }
  if (url) redirect(url);
}

/** Signed in but never had a subscription: the free trial, same as after sign-up. */
async function startTrialAction(formData: FormData) {
  "use server";
  const authz = await authorizeAction("self:billing");
  if (!authz.ok) redirect(authz.error === "not_signed_in" ? "/sign-in" : "/me");
  await startTrialForSignedInPatient(authz.actor.clerkUserId, formData.get("planId") as string | null);
  redirect("/onboarding");
}

/** Overdue payment: fix the card in Stripe's portal instead of buying a second subscription. */
async function openPortalAction() {
  "use server";
  const authz = await authorizeAction("self:billing");
  if (!authz.ok) redirect(authz.error === "not_signed_in" ? "/sign-in" : "/me");
  const { url } = await createPortalSession(authz.actor.clerkUserId, "/pricing");
  redirect(url);
}

/** true = tick, false = dash; objects are rendered as text (counts / response times). */
type Cell = boolean | { consults: number } | { days: number } | { hours: number };

/** Row ids (text in pricing.table.rows), cells in plan order: app, guided, supported. */
const TABLE_ROWS: [string, ...Cell[]][] = [
  ["programme", true, true, true],
  ["guidance", true, true, true],
  ["scans", true, true, true],
  ["timeline", true, true, true],
  ["reports", true, true, true],
  ["knowledge", true, true, true],
  ["share", true, true, true],
  ["consults", false, { consults: 2 }, { consults: 6 }],
  ["notes", false, true, true],
  ["sameClinician", false, false, true],
  ["messages", false, false, true],
  ["scanReviews", false, false, true],
  ["support", { days: 1 }, { hours: 4 }, { hours: 4 }],
];

async function PlanCard({ plan, billing }: { plan: Plan; billing: BillingStatus | null }) {
  const t = await getTranslations("pricing");
  const locale = (await getLocale()) as Locale;
  const hasActiveAccess = billing?.status === "trialing" || billing?.status === "active";
  // i18n-ignore
  const btnClass = `btn btn-block${plan.best ? "" : " btn-ghost"}`;

  return (
    <div className={`price${plan.best ? " price-best" : ""}`}>
      {plan.best && <div className="price-tag">{t("card.mostChosen")}</div>}
      <div className="price-name">{t(`plans.${plan.id}.name`)}</div>
      <div className="price-amt">
        <b>{money(plan.price, locale)}</b>
        <span>{t("card.period", { months: plan.months })}</span>
      </div>
      <div className="price-day">{t("card.perDay", { price: money(plan.perDay, locale) })}</div>
      <ul className="price-list">
        {plan.features.map((f) => (
          <li key={f}>
            <Icon name="check" size={15} />
            <span>{t.rich(`plans.${plan.id}.features.${f}`, { b: (c) => <b>{c}</b> })}</span>
          </li>
        ))}
      </ul>
      <div className="price-for">{t(`plans.${plan.id}.forWho`)}</div>
      {hasActiveAccess ? (
        <Link className={btnClass} href="/dashboard">
          {t("card.goToDashboard")}
        </Link>
      ) : billing?.status === "past_due" || billing?.status === "unpaid" ? (
        <form action={openPortalAction}>
          <button type="submit" className={btnClass}>
            {t("card.updatePayment")}
          </button>
        </form>
      ) : billing?.status === "none" ? (
        // Signed in, never had a subscription: they still get the free trial.
        <form action={startTrialAction}>
          <input type="hidden" name="planId" value={plan.id} />
          <button type="submit" className={btnClass}>
            {t("card.startTrial", { days: extras.trialDays })}
          </button>
        </form>
      ) : billing !== null ? (
        // Signed in, trial or subscription already ended — no second free trial.
        <form action={startCheckoutAction}>
          <input type="hidden" name="priceId" value={plan.stripePriceId} />
          <button type="submit" className={btnClass}>
            {t("card.subscribe")}
          </button>
        </form>
      ) : (
        <Link className={btnClass} href={`/sign-up?plan=${plan.id}`}>
          {t("card.startTrial", { days: extras.trialDays })}
        </Link>
      )}
    </div>
  );
}

const NOTICES = ["trial_ended", "payment_failed", "no_plan", "cancelled"] as const;

export default async function PricingPage({ searchParams }: PageProps<"/pricing">) {
  const { userId } = await auth();
  const billing = userId ? await getBillingStatus(userId) : null;
  const sp = await searchParams;
  const requested = sp.checkout === "cancelled" ? "cancelled" : sp.reason;
  const notice = NOTICES.find((n) => n === requested) ?? null;

  const t = await getTranslations("pricing");
  const tFaq = await getTranslations("faq.sections.pricing.items");
  const format = await getFormatter();
  const locale = (await getLocale()) as Locale;

  // The most-asked pricing questions from /faq (same answers, one source).
  const pricingFaq = (["trial", "afterPlan", "upgrade", "refund"] as const).map((id) => findFaqItem("pricing", id)!);

  const cellText = (c: Exclude<Cell, boolean>) =>
    "consults" in c
      ? format.number(c.consults)
      : "days" in c
        ? t("table.days", { count: c.days })
        : t("table.hours", { count: c.hours });

  return (
    <>
      <SiteHeader />

      <main id="main">
      <PageBand center overlap eyebrow={t("hero.eyebrow")} title={t("hero.title")} lead={t("hero.lead")} />

      <section className="pull-up" style={{ paddingBottom: "var(--s-9)" }}>
        <div className="wrap">
          {notice && (
            <div className="note note-clinical pricing-notice" role="status">
              <Icon name="info" size={19} className="note-icon" />
              <div>
                <b>{t(`notice.${notice}.title`)}</b> {t(`notice.${notice}.body`)}
              </div>
            </div>
          )}
          <div className="price-grid">
            {plans.map((p) => (
              <PlanCard plan={p} billing={billing} key={p.id} />
            ))}
          </div>
        </div>
      </section>

      <section className="section-sm section-tint">
        <div className="wrap-mid">
          <h2 className="band-section-title center">{t("table.title")}</h2>
          <div className="tbl-wrap" style={{ marginTop: 32 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("table.feature")}</th>
                  {plans.map((p) => (
                    <th className="center" key={p.id}>
                      {p.consults ? t("table.consultsHeader", { count: p.consults }) : t(`plans.${p.id}.name`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {TABLE_ROWS.map((row) => {
                  const [id, ...cells] = row;
                  return (
                    <tr key={id}>
                      <td>{t(`table.rows.${id}`, { count: locales.length })}</td>
                      {cells.map((c, i) => (
                        <td className="center" key={i}>
                          {c === true ? (
                            <span className="tick">
                              <Icon name="check" size={16} />
                            </span>
                          ) : c === false ? (
                            <span className="dash">—</span>
                          ) : (
                            <span className="strong">{cellText(c)}</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section-sm">
        <div className="wrap-mid">
          <div className="grid g2">
            <div className="card card-pad-lg">
              <h3 className="h-card">{t("extras.extension.title")}</h3>
              <p className="mt-4">{t("extras.extension.body", { price: money(extras.extension.price, locale) })}</p>
            </div>
            <div className="card card-pad-lg">
              <h3 className="h-card">{t("extras.consult.title")}</h3>
              <p className="mt-4">{t("extras.consult.body", { price: money(extras.consult.price, locale) })}</p>
            </div>
            <div className="card card-pad-lg">
              <h3 className="h-card">{t("extras.referral.title")}</h3>
              <p className="mt-4">{t("extras.referral.body", { discount: extras.referralDiscount / 100 })}</p>
            </div>
            <div className="card card-pad-lg card-warm">
              <h3 className="h-card">{t("extras.reducedCost.title")}</h3>
              <p className="mt-4">{t("extras.reducedCost.body")}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section-sm section-tint">
        <div className="wrap-read">
          <h2 className="band-section-title center">{t("faq.title")}</h2>
          <div className="stack" style={{ marginTop: 28 }}>
            {pricingFaq.map((item) => (
              <details className="acc faq-item" key={item.id}>
                <summary>
                  <span>{tFaq(`${item.id}.q`)}</span>
                </summary>
                <div className="acc-body prose">
                  <FaqAnswer section="pricing" item={item} />
                </div>
              </details>
            ))}
          </div>
          <p className="center" style={{ marginTop: 28 }}>
            <Link className="link-arrow" href="/faq#pricing">
              {t("faq.all")}
              <Icon name="arrow-right" size={16} />
            </Link>
          </p>
        </div>
      </section>
      </main>

      <Footer />
    </>
  );
}
