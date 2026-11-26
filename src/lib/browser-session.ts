/**
 * Sign-out when the browser is closed.
 *
 * Clerk keeps a patient signed in across browser restarts. For a health app
 * on shared or family devices we don't want that, so proxy.ts adds a marker
 * cookie with no expiry date (a "session cookie": the browser deletes it when
 * it closes):
 *
 *   - Any page visited while signed out sets the marker, so whoever signs in
 *     afterwards in this browser session has it.
 *   - A signed-in visitor WITHOUT the marker has closed the browser since
 *     signing in: they go to /session-ended, which signs them out with Clerk
 *     and sends them to the login page with a short explanation.
 *
 * API routes are not affected (the mobile app sends a Bearer token instead).
 * Note: browsers set to "continue where you left off" may restore session
 * cookies; Clerk's inactivity timeout (Clerk dashboard → Sessions) covers that.
 */
export const BROWSER_SESSION_COOKIE = "palsya_browser_session";

/** Where a signed-in visitor without the marker is sent to be signed out. */
export const SESSION_ENDED_PATH = "/session-ended";
