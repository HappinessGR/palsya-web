import { NextResponse } from "next/server";
import { authorizeApi } from "../../../../src/lib/authz";
import { createResubscribeCheckoutSession } from "../../../../lib/billing/trial-subscription.service";

export async function POST(req: Request) {
  // Patients only: 401 when signed out, 403 for clinicians/admins (src/lib/permissions.ts).
  const authz = await authorizeApi("self:billing");
  if (!authz.ok) return authz.response;

  const { priceId } = ((await req.json().catch(() => ({}))) ?? {}) as { priceId?: string };
  if (typeof priceId !== "string" || !priceId) {
    return NextResponse.json({ error: "priceId is required" }, { status: 400 });
  }

  try {
    const { url } = await createResubscribeCheckoutSession(authz.actor.clerkUserId, priceId);
    return NextResponse.json({ url });
  } catch (err) {
    if (err instanceof Error && err.message === "already_subscribed") {
      return NextResponse.json({ error: "already_subscribed" }, { status: 409 });
    }
    console.error("createResubscribeCheckoutSession failed", err);
    return NextResponse.json({ error: "Could not start checkout" }, { status: 500 });
  }
}
