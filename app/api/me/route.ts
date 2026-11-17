import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "../../../src/db";
import { patientProfiles } from "../../../src/db/schema/users";
import { authorizeSignedInApi } from "../../../src/lib/authz";
import { hasPhotoConsent } from "../../../src/lib/scans";
import { getBillingStatus } from "../../../lib/billing/trial-subscription.service";

/**
 * GET /api/me — who the caller is, for the mobile app straight after sign-in.
 * The account comes from the Clerk session (cookie or "Authorization: Bearer
 * <session token>") and the role from users.role; nothing is read from the request.
 * `patient` is null for clinicians and admins.
 */
export async function GET() {
  const auth = await authorizeSignedInApi();
  if (!auth.ok) return auth.response;
  const { actor } = auth;

  let patient = null;
  if (actor.role === "patient") {
    const [profile] = await db
      .select({ id: patientProfiles.id, phase: patientProfiles.phase, clinicianId: patientProfiles.assignedClinicianId })
      .from(patientProfiles)
      .where(eq(patientProfiles.userId, actor.userId));
    const [billing, photoConsent] = await Promise.all([getBillingStatus(actor.clerkUserId), hasPhotoConsent(actor.userId)]);
    patient = {
      profileId: profile?.id ?? null,
      phase: profile?.phase ?? null,
      hasClinician: Boolean(profile?.clinicianId),
      photoConsent,
      billing,
    };
  }

  return NextResponse.json({ id: actor.userId, fullName: actor.fullName, email: actor.email, role: actor.role, patient });
}
