/**
 * Site-wide password while the site isn't public yet.
 *
 * Set SITE_PASSWORD on Railway to turn it on; remove it to open the site.
 * Visitors enter the password once on /preview-access and get a cookie that
 * holds a SHA-256 of the password (never the password itself), valid 30 days.
 * Changing SITE_PASSWORD signs everyone out of the preview.
 *
 * Used by proxy.ts (every request) and app/preview-access/actions.ts. No
 * "server-only" import because proxy.ts loads it; it only reads a server env var.
 */
export const PREVIEW_COOKIE = "palsya_preview";
export const PREVIEW_MAX_AGE = 30 * 24 * 60 * 60; // 30 days, in seconds

export function previewPassword(): string | null {
  const p = process.env.SITE_PASSWORD?.trim();
  return p ? p : null;
}

export async function previewToken(password: string): Promise<string> {
  // i18n-ignore -- hash input, not UI text
  const data = new TextEncoder().encode(`palsya-preview:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Paths that must work without the preview password. */
export function bypassesPreview(pathname: string): boolean {
  return (
    pathname === "/preview-access" ||
    pathname.startsWith("/api/webhooks/") || // Stripe and Clerk call these, not people
    pathname.startsWith("/__clerk")
  );
}

/** Only same-site relative paths, so ?next= can't send people elsewhere. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
