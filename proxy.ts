import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { bypassesPreview, PREVIEW_COOKIE, previewPassword, previewToken } from "./src/lib/preview-gate";
import { BROWSER_SESSION_COOKIE, SESSION_ENDED_PATH } from "./src/lib/browser-session";

const isProtectedPage = createRouteMatcher([
  "/dashboard(.*)",
  "/patient(.*)",
  "/clinician(.*)",
  "/admin(.*)",
  "/onboarding(.*)",
  "/welcome-back",
  "/auth/continue",
  "/me",
  "/billing(.*)",
]);

// 1. Preview password (src/lib/preview-gate.ts): while SITE_PASSWORD is set,
//    every page needs the preview cookie first; search engines are told not
//    to index anything.
// 2. Signed-in check only. Which role may open which page is enforced on the
//    server by each area's layout (src/lib/authz.ts requirePagePermission), and
//    every API route checks its own permission (authorizeApi → 401/403 JSON) —
//    API routes are deliberately not listed here so they answer with a status
//    code instead of a sign-in redirect. Roles are read from the database, never
//    from the request.
export default clerkMiddleware(async (auth, req) => {
  const password = previewPassword();
  if (password) {
    const { pathname, search } = req.nextUrl;
    const ok = req.cookies.get(PREVIEW_COOKIE)?.value === (await previewToken(password));
    // The mobile app has no preview cookie. An API call that carries a Clerk
    // session token is let through to the route, which still checks the token
    // and the role itself (401/403); pages always need the cookie.
    const tokenApiCall = pathname.startsWith("/api/") && /^Bearer \S/.test(req.headers.get("authorization") ?? "");
    if (!ok && !tokenApiCall && !bypassesPreview(pathname)) {
      if (pathname.startsWith("/api/") || pathname.startsWith("/trpc/")) {
        return NextResponse.json({ error: "preview_locked" }, { status: 401 });
      }
      const url = req.nextUrl.clone();
      url.pathname = "/preview-access";
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      const res = NextResponse.redirect(url);
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }
  }

  if (isProtectedPage(req)) await auth.protect();

  // 3. Signed out when the browser closes (src/lib/browser-session.ts). Pages only.
  const { pathname } = req.nextUrl;
  const isPage = !pathname.startsWith("/api/") && !pathname.startsWith("/trpc/") && !pathname.startsWith("/__clerk");
  let setMarker = false;
  if (isPage && !req.cookies.has(BROWSER_SESSION_COOKIE)) {
    const { userId } = await auth();
    if (userId && pathname !== SESSION_ENDED_PATH) {
      const url = req.nextUrl.clone();
      url.pathname = SESSION_ENDED_PATH;
      url.search = "";
      return NextResponse.redirect(url);
    }
    // Signed out (or on the sign-out page): mark this browser session.
    setMarker = !userId;
  }

  if (password || setMarker) {
    const res = NextResponse.next();
    if (password) res.headers.set("X-Robots-Tag", "noindex, nofollow");
    if (setMarker) {
      // No maxAge/expires: the browser deletes it when it closes.
      res.cookies.set(BROWSER_SESSION_COOKIE, "1", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
      });
    }
    return res;
  }
});

export const config = {
  matcher: ["/((?!_next|.*\\..*).*)", "/(api|trpc)(.*)", "/__clerk/:path*"],
};
