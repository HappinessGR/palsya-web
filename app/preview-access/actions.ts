"use server";

import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIp } from "../../src/lib/password-reset";
import { PREVIEW_COOKIE, PREVIEW_MAX_AGE, previewPassword, previewToken, safeNext } from "../../src/lib/preview-gate";

// Per-IP limit, in memory: stops someone guessing the password from one address.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRIES = 10;
const tries = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (tries.get(ip) ?? []).filter((at) => now - at < WINDOW_MS);
  hits.push(now);
  tries.set(ip, hits);
  if (tries.size > 10_000) tries.clear();
  return hits.length > MAX_TRIES;
}

const sha = (s: string) => crypto.createHash("sha256").update(s).digest();

/** Checks the preview password and sets the preview cookie. */
export async function previewAccessAction(form: FormData): Promise<void> {
  const next = safeNext(form.get("next"));
  const password = previewPassword();
  if (!password) redirect(next);

  const back = (error: string) => redirect(`/preview-access?error=${error}&next=${encodeURIComponent(next)}`);
  if (rateLimited(clientIp(await headers()))) back("rateLimited");

  const given = form.get("password");
  const ok = typeof given === "string" && crypto.timingSafeEqual(sha(given.trim()), sha(password));
  if (!ok) back("wrong");

  (await cookies()).set(PREVIEW_COOKIE, await previewToken(password), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PREVIEW_MAX_AGE,
  });
  redirect(next);
}
