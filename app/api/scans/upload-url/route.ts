import { authorizeApi } from "../../../../src/lib/authz";
import { createUploadUrl } from "../../../../src/lib/scans";
import { invalidBody, readJson, scanResponse, scansLocked } from "../_http";

/**
 * POST /api/scans/upload-url — a presigned URL to upload one photo of a draft
 * scan straight to storage (valid 5 minutes). Body:
 *   { scanId, step: rest|brow|smile|eyes, contentType: image/jpeg|image/png|image/heic, byteSize }
 * Then the app PUTs the file to `uploadUrl` and confirms with POST /api/scans/[id]/photos.
 */
export async function POST(req: Request) {
  const auth = await authorizeApi("self:programme");
  if (!auth.ok) return auth.response;
  const locked = await scansLocked(auth.actor.clerkUserId);
  if (locked) return locked;
  const body = await readJson(req);
  if (body === undefined) return invalidBody();
  return scanResponse(await createUploadUrl(auth.actor, body), "upload");
}
