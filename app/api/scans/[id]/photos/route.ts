import { authorizeApi } from "../../../../../src/lib/authz";
import { confirmPhoto } from "../../../../../src/lib/scans";
import { invalidBody, readJson, scanResponse } from "../../_http";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/scans/[id]/photos — confirm a photo the app has uploaded to the
 * URL from POST /api/scans/upload-url. Body: { uploadKey }. The stored file's
 * size and real type are checked; a file that fails is deleted. Confirming a
 * step again replaces that photo.
 */
export async function POST(req: Request, { params }: Ctx) {
  const auth = await authorizeApi("self:programme");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const body = await readJson(req);
  if (body === undefined) return invalidBody();
  return scanResponse(await confirmPhoto(auth.actor, id, body), "scan");
}
