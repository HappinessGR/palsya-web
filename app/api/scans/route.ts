import { NextResponse } from "next/server";
import { authorizeApi } from "../../../src/lib/authz";
import { createScan, listOwnScans, SCAN_ERROR_STATUS } from "../../../src/lib/scans";

/** GET /api/scans — the signed-in patient's scans, newest first. */
export async function GET() {
  const auth = await authorizeApi("self:programme");
  if (!auth.ok) return auth.response;
  const scans = await listOwnScans(auth.actor);
  if (!scans) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json({ scans });
}

/** POST /api/scans — start a draft scan. Optional JSON body { takenAt?: ISO date-time, source?: "mobile" | "web" }. */
export async function POST(req: Request) {
  const auth = await authorizeApi("self:programme");
  if (!auth.ok) return auth.response;

  const text = await req.text();
  let body: unknown = {};
  if (text.trim()) {
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "invalid_body" }, { status: 400 });
    }
  }

  const result = await createScan(auth.actor, body);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: SCAN_ERROR_STATUS[result.error] });
  return NextResponse.json({ scan: result.value }, { status: 201 });
}
