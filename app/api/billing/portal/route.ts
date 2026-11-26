import { NextResponse } from "next/server";
import { authorizeApi } from "../../../../src/lib/authz";
import { logAction } from "../../../../src/lib/audit";
import { createPortalSession, StaleSubscriptionError } from "../../../../lib/billing/trial-subscription.service";

/**
 * POST /api/billing/portal — a Stripe Customer Portal link for the signed-in
 * patient (cancel, switch plan, update card, invoices). Optional body
 * { return: "settings" | "pricing" } picks where Stripe sends them back.
 */
export async function POST(req: Request) {
  const authz = await authorizeApi("self:billing");
  if (!authz.ok) return authz.response;

  const body = (await req.json().catch(() => ({}))) as { return?: string };
  const returnPath = body.return === "pricing" ? "/pricing" : "/dashboard/settings?tab=subscription";

  try {
    const { url } = await createPortalSession(authz.actor.clerkUserId, returnPath);
    await logAction(authz.actor.userId, "billing_portal_opened", { type: "subscription", id: null });
    return NextResponse.json({ url });
  } catch (err) {
    if (err instanceof StaleSubscriptionError) {
      return NextResponse.json({ error: "subscription_reset" }, { status: 409 });
    }
    console.error("createPortalSession failed", err);
    return NextResponse.json({ error: "could_not_open_portal" }, { status: 500 });
  }
}
