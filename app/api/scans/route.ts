import { authorizeApi } from "../../../src/lib/authz";
import { createScan, listOwnScans } from "../../../src/lib/scans";
import { invalidBody, readJson, scanResponse, scansLocked } from "./_http";

/** GET /api/scans — the signed-in patient's scans, newest first, with short-lived photo view URLs. */
export async function GET() {
  const auth = await authorizeApi("self:programme");
  if (!auth.ok) return auth.response;
  return scanResponse(await listOwnScans(auth.actor), "scans");
}

/** POST /api/scans — start a draft scan. Optional JSON body { takenAt?: ISO date-time, source?: "mobile" | "web" }. */
export async function POST(req: Request) {
  const auth = await authorizeApi("self:programme");
  if (!auth.ok) return auth.response;
  const locked = await scansLocked(auth.actor.clerkUserId);
  if (locked) return locked;
  const body = await readJson(req);
  if (body === undefined) return invalidBody();
  return scanResponse(await createScan(auth.actor, body), "scan", 201);
}
