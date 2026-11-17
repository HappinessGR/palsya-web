import { NextResponse } from "next/server";
import { authorizeApi, authorizeSignedInApi } from "../../../../../../src/lib/authz";
import { PHOTO_MAX_BYTES, readPhoto, savePhoto, SCAN_ERROR_STATUS } from "../../../../../../src/lib/scans";

type Ctx = { params: Promise<{ id: string; step: string }> };

/** Reads the request body, giving up as soon as it passes `max` bytes. Null = too large. */
async function readCapped(req: Request, max: number): Promise<Uint8Array | null> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return null;
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/**
 * PUT /api/scans/[id]/photos/[step] — upload one photo of a draft scan.
 * The request body is the image file itself (JPEG, PNG or WebP, up to 8 MB);
 * step is rest, brow, smile or eyes. Uploading a step again replaces it.
 */
export async function PUT(req: Request, { params }: Ctx) {
  const auth = await authorizeApi("self:programme");
  if (!auth.ok) return auth.response;
  const { id, step } = await params;

  const bytes = await readCapped(req, PHOTO_MAX_BYTES);
  if (!bytes) return NextResponse.json({ error: "too_large" }, { status: 413 });

  const result = await savePhoto(auth.actor, id, step, bytes);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: SCAN_ERROR_STATUS[result.error] });
  return NextResponse.json({ scan: result.value });
}

/**
 * GET /api/scans/[id]/photos/[step] — the image. The patient who owns the
 * scan, the clinician assigned to them, or an admin; 404 for everyone else.
 */
export async function GET(_req: Request, { params }: Ctx) {
  const auth = await authorizeSignedInApi();
  if (!auth.ok) return auth.response;
  const { id, step } = await params;
  const photo = await readPhoto(auth.actor, id, step);
  if (!photo) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return new NextResponse(Buffer.from(photo.bytes), {
    headers: {
      "Content-Type": photo.contentType,
      "Content-Length": String(photo.bytes.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
