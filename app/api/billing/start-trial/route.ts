import { NextResponse } from "next/server";
import { authorizeApi } from "../../../../src/lib/authz";
import { startTrialForSignedInPatient } from "../../../../lib/billing/start-trial";

/**
 * Called from app/sign-up/starting-trial right after a Clerk sign-up
 * completes, with the plan id the patient picked on the pricing page.
 * Idempotent: a reload must not create a second Stripe customer/subscription.
 */
export async function POST(req: Request) {
  // Patients only: 401 when signed out, 403 for clinicians/admins (src/lib/permissions.ts).
  const authz = await authorizeApi("self:billing");
  if (!authz.ok) return authz.response;

  const { planId } = ((await req.json().catch(() => ({}))) ?? {}) as { planId?: unknown };

  try {
    const result = await startTrialForSignedInPatient(authz.actor.clerkUserId, typeof planId === "string" ? planId : null);
    return NextResponse.json({ ok: true, alreadyStarted: result === "already_started" });
  } catch (err) {
    console.error("startCardlessTrial failed", err);
    return NextResponse.json({ error: "Could not start trial" }, { status: 500 });
  }
}
