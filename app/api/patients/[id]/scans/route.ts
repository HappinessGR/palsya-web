import { authorizeSignedInApi } from "../../../../../src/lib/authz";
import { listPatientScans } from "../../../../../src/lib/scans";
import { scanResponse } from "../../../scans/_http";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/patients/[id]/scans — a patient's completed scans, newest first,
 * with short-lived photo view URLs. [id] is the patient profile id. Only the
 * clinician assigned to that patient and admins; everyone else gets 404, so it
 * never reveals whether the patient exists.
 */
export async function GET(_req: Request, { params }: Ctx) {
  const auth = await authorizeSignedInApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  return scanResponse(await listPatientScans(auth.actor, id), "scans");
}
