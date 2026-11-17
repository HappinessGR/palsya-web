import { NextResponse } from "next/server";
import { authorizeSignedInApi } from "../../../../../src/lib/authz";
import { listPatientScans } from "../../../../../src/lib/scans";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/patients/[id]/scans — a patient's completed scans, newest first.
 * [id] is the patient profile id. Only the clinician assigned to that patient
 * and admins; everyone else gets 404, so it never reveals whether the patient exists.
 */
export async function GET(_req: Request, { params }: Ctx) {
  const auth = await authorizeSignedInApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const scans = await listPatientScans(auth.actor, id);
  if (!scans) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ scans });
}
