import { NextResponse } from "next/server";
import { authorizeApi, authorizeSignedInApi } from "../../../../src/lib/authz";
import { deleteScan, getScan } from "../../../../src/lib/scans";
import { scanResponse } from "../_http";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/scans/[id] — one scan with short-lived photo view URLs. The patient
 * who owns it, the clinician assigned to that patient, or an admin; 404 for everyone else.
 */
export async function GET(_req: Request, { params }: Ctx) {
  const auth = await authorizeSignedInApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  return scanResponse(await getScan(auth.actor, id), "scan");
}

/** DELETE /api/scans/[id] — the patient deletes their own scan: its files in storage, then its rows. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const auth = await authorizeApi("self:programme");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const result = await deleteScan(auth.actor, id);
  if (!result.ok) return scanResponse(result, "scan");
  return new NextResponse(null, { status: 204 });
}
