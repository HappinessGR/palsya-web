import "server-only";
import { cache } from "react";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "../../src/db";
import { consultations } from "../../src/db/schema/consultations";
import { subscriptions } from "../../src/db/schema/subscriptions";
import { patientProfiles, users } from "../../src/db/schema/users";
import { plans } from "../../app/lib/content";
import { planForPrice } from "./trial-subscription.service";

/**
 * What a patient may use, by plan. The single definition: pages, the
 * sidebar, server actions and the mobile API ask this file, so changing
 * what the free trial includes means editing TRIAL_FEATURES only.
 *
 *   sessions  — Today, the daily session, exercises, routine, taping
 *   library   — articles and guides
 *   report    — the progress report
 *   scans     — taking face scans (web and app)
 *   progress  — stage progress, timeline, milestones, log
 *   consults  — booking calls (also limited to the plan's included number)
 */
export type Feature = "sessions" | "library" | "report" | "scans" | "progress" | "consults";

export const ALL_FEATURES: readonly Feature[] = ["sessions", "library", "report", "scans", "progress", "consults"];

/** The 7-day free trial: the daily exercises and reading. Everything else starts with the paid plan. */
const TRIAL_FEATURES: readonly Feature[] = ["sessions", "library", "report"];

/** Consultations that use up one of the plan's included calls (declined/cancelled ones don't). */
const COUNTED: (typeof consultations.$inferSelect)["status"][] = ["requested", "confirmed", "reschedule_proposed"];

export interface Entitlements {
  /** "trial" = free trial; "paid" = the plan has started; "none" = no access (handled by the layout). */
  tier: "trial" | "paid" | "none";
  planId: string | null;
  features: Feature[];
  hasCard: boolean;
  consults: { included: number; used: number; remaining: number };
}

const NONE: Entitlements = {
  tier: "none",
  planId: null,
  features: [],
  hasCard: false,
  consults: { included: 0, used: 0, remaining: 0 },
};

/** Cached per request: the layout, the sidebar and the page can all ask. */
export const getEntitlements = cache(async (clerkUserId: string): Promise<Entitlements> => {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.clerkUserId, clerkUserId));
  if (!sub) return NONE;

  const plan = planForPrice(sub.priceId);
  const hasCard = !!sub.cardLast4;
  if (sub.status === "trialing") {
    return { ...NONE, tier: "trial", planId: plan?.id ?? null, features: [...TRIAL_FEATURES], hasCard };
  }
  if (sub.status !== "active") return { ...NONE, planId: plan?.id ?? null, hasCard };

  const included = plan?.consults ?? 0;
  let used = 0;
  if (included > 0) {
    // Calls booked in this billing period. Rows synced before current_period_start
    // existed fall back to "period end minus the plan's length".
    const months = plan?.months ?? 3;
    const periodStart =
      sub.currentPeriodStart ??
      (sub.currentPeriodEnd ? new Date(new Date(sub.currentPeriodEnd).setMonth(sub.currentPeriodEnd.getMonth() - months)) : new Date(0));
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(consultations)
      .innerJoin(patientProfiles, eq(patientProfiles.id, consultations.patientProfileId))
      .innerJoin(users, eq(users.id, patientProfiles.userId))
      .where(and(eq(users.clerkUserId, clerkUserId), inArray(consultations.status, COUNTED), gte(consultations.createdAt, periodStart)));
    used = n;
  }

  return {
    tier: "paid",
    planId: plan?.id ?? null,
    features: [...ALL_FEATURES],
    hasCard,
    consults: { included, used, remaining: Math.max(0, included - used) },
  };
});

export async function hasFeature(clerkUserId: string, feature: Feature): Promise<boolean> {
  return (await getEntitlements(clerkUserId)).features.includes(feature);
}

/** The cheapest plans that include consultations, for "available on Guided and Supported". */
export const plansWithConsults = plans.filter((p) => p.consults > 0).map((p) => p.id);
