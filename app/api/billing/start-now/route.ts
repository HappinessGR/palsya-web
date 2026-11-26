import { NextResponse } from "next/server";
import { authorizeApi } from "../../../../src/lib/authz";
import { logAction } from "../../../../src/lib/audit";
import {
  endTrialNow,
  StaleSubscriptionError,
  StartNowError,
} from "../../../../lib/billing/trial-subscription.service";

/**
 * POST /api/billing/start-now — end the signed-in patient's free trial and
 * start the paid plan today (the saved card is charged now), so scans,
 * progress tracking and consultations unlock. No body.
 *
 *   200 { status }                       "active" when paid; anything else = the bank refused / needs action
 *   409 { error: "no_card" | "not_trialing" | "subscription_reset" }
 */
export async function POST() {
  const authz = await authorizeApi("self:billing");
  if (!authz.ok) return authz.response;

  try {
    const { status } = await endTrialNow(authz.actor.clerkUserId);
    await logAction(authz.actor.userId, "billing_trial_ended_early", { type: "subscription", id: null }, { status });
    return NextResponse.json({ status });
  } catch (err) {
    if (err instanceof StartNowError) return NextResponse.json({ error: err.message }, { status: 409 });
    if (err instanceof StaleSubscriptionError) return NextResponse.json({ error: "subscription_reset" }, { status: 409 });
    console.error("endTrialNow failed", err);
    return NextResponse.json({ error: "could_not_start" }, { status: 500 });
  }
}
