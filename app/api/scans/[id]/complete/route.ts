import { NextResponse } from "next/server";
import { authorizeApi } from "../../../../../src/lib/authz";
import { completeScan, SCAN_ERROR_STATUS } from "../../../../../src/lib/scans";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/scans/[id]/complete — finish a draft scan; needs all four photos. */
export async function POST(_req: Request, { params }: Ctx) {
  const auth = await authorizeApi("self:programme");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const result = await completeScan(auth.actor, id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: SCAN_ERROR_STATUS[result.error] });
  return NextResponse.json({ scan: result.value });
}
