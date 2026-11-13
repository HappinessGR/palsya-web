"use server";

import { redirect } from "next/navigation";
import { authorizeAction } from "../../src/lib/authz";
import { touchLastSeen } from "../../src/lib/patient-activity";
import { getOrCreatePatientIdentity } from "../../src/lib/patient-identity";

/** "Return to my programme": records the visit so the screen doesn't show again, then opens the dashboard. */
export async function returnToProgramme(): Promise<void> {
  const authz = await authorizeAction("self:programme");
  if (!authz.ok) redirect("/sign-in");

  const { patientProfileId } = await getOrCreatePatientIdentity();
  await touchLastSeen(patientProfileId, null, true);
  redirect("/dashboard");
}
