import "server-only";
import { currentUser } from "@clerk/nextjs/server";
import { plans } from "../../app/lib/content";
import { getBillingStatus, startCardlessTrial } from "./trial-subscription.service";
import { flagSameEmail } from "../../src/lib/duplicates";

/**
 * Starts the signed-in patient's free trial on the plan they picked, unless
 * they already have (or had) a subscription — a trial is offered once.
 * Shared by POST /api/billing/start-trial and the pricing page.
 */
export async function startTrialForSignedInPatient(
  clerkUserId: string,
  planId: string | null | undefined,
): Promise<"started" | "already_started"> {
  const existing = await getBillingStatus(clerkUserId);
  if (existing.status !== "none") return "already_started";

  const plan = plans.find((p) => p.id === planId) ?? plans[1];
  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress ?? "";
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ") || email;

  await startCardlessTrial({ clerkUserId, email, name, priceId: plan.stripePriceId });
  // Same person, new email address? Flag for an admin; never blocks the trial.
  await flagSameEmail(clerkUserId).catch((err) => console.error("[billing] duplicate email check failed", err));
  return "started";
}
