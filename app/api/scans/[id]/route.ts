import { NextResponse } from "next/server";
import { authorizeApi, authorizeSignedInApi } from "../../../../src/lib/authz";
import { deleteScan, getScan, SCAN_ERROR_STATUS } from "../../../../src/lib/scans";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/scans/[id] — one scan with its photo list. The patient who owns it,
 * the clinician assigned to that patient, or an admin; 404 for everyone else.
 */
export async function GET(_req: Request, { params }: Ctx) {
  const auth = await authorizeSignedInApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const scan = await getScan(auth.actor, id);
  if (!scan) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ scan });
}

/** DELETE /api/scans/[id] — the patient deletes their own scan and its photos. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const auth = await authorizeApi("self:programme");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const result = await deleteScan(auth.actor, id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: SCAN_ERROR_STATUS[result.error] });
  return new NextResponse(null, { status: 204 });
}
