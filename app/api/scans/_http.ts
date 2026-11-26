import { NextResponse } from "next/server";
import { SCAN_ERROR_STATUS, type ScanResult } from "../../../src/lib/scans";
import { hasFeature } from "../../../lib/billing/entitlements";

/** Shared by the routes under app/api/scans (a "_" file is never a route itself). */

/** The JSON body, {} when empty, or undefined when it is not valid JSON. */
export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Taking new scans is part of the paid plan (lib/billing/entitlements.ts).
 * Returns a 403 `{ error: "plan_required" }` response when it isn't, else null.
 * Listing and deleting existing scans stay open: they are the patient's own data.
 */
export async function scansLocked(clerkUserId: string): Promise<NextResponse | null> {
  if (await hasFeature(clerkUserId, "scans")) return null;
  return NextResponse.json({ error: "plan_required" }, { status: 403 });
}

export function invalidBody() {
  return NextResponse.json({ error: "invalid_body" }, { status: 400 });
}

/** `{ [key]: value }` with `status`, or `{ error }` with its status. */
export function scanResponse<T>(result: ScanResult<T>, key: string, status = 200) {
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: SCAN_ERROR_STATUS[result.error] });
  return NextResponse.json({ [key]: result.value }, { status, headers: { "Cache-Control": "private, no-store" } });
}
