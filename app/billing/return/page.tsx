import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { syncCheckoutSession } from "../../../lib/billing/trial-subscription.service";

/**
 * Stripe Checkout's success_url. Copies the new subscription into our DB
 * before going on to the dashboard, so the access check doesn't bounce a
 * patient who has just paid back to /pricing while the webhook is still on
 * its way. The webhook does the same sync again later; that is harmless.
 */
export default async function BillingReturnPage({ searchParams }: PageProps<"/billing/return">) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const { session_id: sessionId } = await searchParams;
  if (typeof sessionId === "string" && /^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    try {
      await syncCheckoutSession(userId, sessionId);
    } catch (err) {
      // The webhook will still sync it; the dashboard guard explains if not yet.
      console.error("syncCheckoutSession failed", err);
    }
  }
  redirect("/dashboard");
}
