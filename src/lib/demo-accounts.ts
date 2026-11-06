import "server-only";

/**
 * Demo/test logins whose passwords admins may see on /admin/users.
 *
 * Real passwords can never be shown: Clerk stores only a one-way hash and its
 * API doesn't return even that. For shared demo accounts, the password is
 * configured here instead, in the server-only env var DEMO_LOGINS:
 *
 *   DEMO_LOGINS={"demo.patient@example.com":"…","demo.clinician@example.com":"…"}
 *
 * Set it in Railway (never commit it). Only list throwaway demo accounts that
 * hold no real patient data. Leave it unset to show no passwords at all.
 */
/** Why DEMO_LOGINS couldn't be used; shown to admins (never includes values). */
export type DemoLoginsProblem = "invalid_json" | "curly_quotes" | "not_object" | "empty";

let cache: { passwords: Map<string, string>; problem: DemoLoginsProblem | null } | null = null;

function load() {
  if (cache) return cache;
  const passwords = new Map<string, string>();
  let problem: DemoLoginsProblem | null = null;
  let raw = process.env.DEMO_LOGINS?.trim();
  // Tolerate the whole value being wrapped in quotes, as some editors do.
  if (raw && /^(['"`])[\s\S]*\1$/.test(raw) && !raw.startsWith('{"')) raw = raw.slice(1, -1).trim();
  if (raw) {
    // Curly quotes from word processors / chat apps become straight quotes.
    const text = raw.replace(/[“”„]/g, '"').replace(/[‘’]/g, "'");
    const add = (email: unknown, password: unknown) => {
      if (typeof email === "string" && email.includes("@") && typeof password === "string" && password) {
        passwords.set(email.trim().toLowerCase(), password);
      }
    };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
    if (Array.isArray(parsed)) {
      // [{"email":"…","password":"…"}, …]
      for (const item of parsed) {
        if (item && typeof item === "object") add((item as Record<string, unknown>).email, (item as Record<string, unknown>).password);
      }
    } else if (parsed && typeof parsed === "object") {
      // {"email":"password", …}
      for (const [email, password] of Object.entries(parsed)) add(email, password);
    } else {
      // Plain lines: "email:password", "email=password" or "email password",
      // separated by new lines, commas or semicolons.
      for (const entry of text.split(/[\n,;]+/)) {
        const m = entry.trim().match(/^["']?([^\s"':=]+@[^\s"':=]+)["']?\s*[:=\s]\s*["']?(.+?)["']?$/);
        if (m) add(m[1], m[2]);
      }
      if (passwords.size === 0) problem = /[“”‘’]/.test(raw) ? "curly_quotes" : "invalid_json";
    }
    if (!problem && passwords.size === 0) problem = Array.isArray(parsed) ? "not_object" : "empty";
  }
  cache = { passwords, problem };
  return cache;
}

export function demoPasswords(): Map<string, string> {
  return load().passwords;
}

/** null when DEMO_LOGINS is unset or fine. */
export function demoLoginsProblem(): DemoLoginsProblem | null {
  return load().problem;
}
