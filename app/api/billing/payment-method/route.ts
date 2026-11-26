import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeApi } from "../../../../src/lib/authz";
import { logAction } from "../../../../src/lib/audit";
import { attachCardFromSetupIntent, CardSetupError } from "../../../../lib/billing/trial-subscription.service";

const Body = z.object({ setupIntentId: z.string().regex(/^seti_[A-Za-z0-9]+$/) });

/** After the Payment Element saved a card: make it the card the subscription is charged to. */
export async function POST(req: Request) {
  // Patients only: 401 when signed out, 403 for clinicians/admins (src/lib/permissions.ts).
  const authz = await authorizeApi("self:billing");
  if (!authz.ok) return authz.response;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_setup_intent" }, { status: 400 });

  try {
    await attachCardFromSetupIntent(authz.actor.clerkUserId, parsed.data.setupIntentId);
    await logAction(authz.actor.userId, "billing_card_added", { type: "subscription", id: null });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof CardSetupError) {
      return NextResponse.json({ error: "invalid_setup_intent" }, { status: 400 });
    }
    console.error("attachCardFromSetupIntent failed", err);
    return NextResponse.json({ error: "could_not_save_card" }, { status: 500 });
  }
}
