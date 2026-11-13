"use server";

import { revalidatePath } from "next/cache";
import { authorizeAction } from "../../../src/lib/authz";
import { patientRespond, requestConsultation, type ConsultError } from "../../../src/lib/consultations";

export type ConsultActionState =
  | { status: "idle" }
  | { status: "ok" }
  | { status: "error"; error: ConsultError | "not_signed_in" | "failed" };

/** The patient asks their assigned clinician for a call. */
export async function requestConsultationAction(_prev: ConsultActionState, formData: FormData): Promise<ConsultActionState> {
  const auth = await authorizeAction("self:programme");
  if (!auth.ok) return { status: "error", error: auth.error };
  try {
    const result = await requestConsultation(auth.actor, formData.get("when"), formData.get("note"));
    if (!result.ok) return { status: "error", error: result.error };
  } catch {
    return { status: "error", error: "failed" };
  }
  revalidatePath("/dashboard/consults");
  return { status: "ok" };
}

/** The patient accepts a proposed time or cancels. The id is only a candidate; the lib scopes it to this patient. */
export async function respondConsultationAction(
  consultationId: string,
  _prev: ConsultActionState,
  formData: FormData,
): Promise<ConsultActionState> {
  const auth = await authorizeAction("self:programme");
  if (!auth.ok) return { status: "error", error: auth.error };
  const intent = formData.get("intent");
  if (intent !== "accept" && intent !== "cancel") return { status: "error", error: "failed" };
  try {
    const result = await patientRespond(auth.actor, consultationId, intent);
    if (!result.ok) return { status: "error", error: result.error };
  } catch {
    return { status: "error", error: "failed" };
  }
  revalidatePath("/dashboard/consults");
  return { status: "ok" };
}
