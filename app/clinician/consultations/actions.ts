"use server";

import { revalidatePath } from "next/cache";
import { authorizeAction } from "../../../src/lib/authz";
import { clinicianRespond, type ConsultError } from "../../../src/lib/consultations";

export type RespondActionState =
  | { status: "idle" }
  | { status: "ok" }
  | { status: "error"; error: ConsultError | "not_signed_in" | "failed" };

/**
 * Accept, decline or reschedule one consultation. The id arrives from the
 * browser, so it is only a candidate: the lib only touches calls booked with
 * the signed-in clinician.
 */
export async function respondAction(consultationId: string, _prev: RespondActionState, formData: FormData): Promise<RespondActionState> {
  const auth = await authorizeAction("patients:assigned:consultations");
  if (!auth.ok) return { status: "error", error: auth.error };
  const intent = formData.get("intent");
  if (intent !== "accept" && intent !== "decline" && intent !== "reschedule") return { status: "error", error: "failed" };
  try {
    const result = await clinicianRespond(auth.actor, consultationId, intent, formData.get("when"), formData.get("note"));
    if (!result.ok) return { status: "error", error: result.error };
  } catch {
    return { status: "error", error: "failed" };
  }
  revalidatePath("/clinician/consultations");
  return { status: "ok" };
}
