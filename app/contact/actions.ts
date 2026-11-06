"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { sendEmail } from "../../lib/email/mailer";
import { contactMessageEmail } from "../../lib/email/templates";
import { clientIp } from "../../src/lib/password-reset";
import { defaultLocale, isLocale, localeNames } from "../../i18n/config";
import { isValidPhone, MESSAGE_MAX, NAME_MAX } from "./shared";

export type ContactValues = { name: string; email: string; phone: string; msg: string; consent: boolean };
export type ContactError = "fill" | "email" | "phone" | "consent" | "tooLong" | "rateLimited" | "failed";
export type ContactState =
  | { status: "idle" }
  | { status: "error"; error: ContactError; values: ContactValues }
  | { status: "sent" };

// No line breaks in single-line fields: they are shown in the email header lines.
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ");

const schema = z.object({
  name: z.string().trim().min(1).max(NAME_MAX).transform(oneLine),
  email: z.string().trim().min(1).max(254),
  phone: z.string().trim().transform(oneLine),
  msg: z.string().trim().min(1),
});

// Per-IP limit, in memory: enough to stop a script hammering the form from one
// address on a single instance. Not shared across instances or restarts.
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const recent = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (recent.get(ip) ?? []).filter((at) => now - at < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) {
    recent.set(ip, hits);
    return true;
  }
  hits.push(now);
  recent.set(ip, hits);
  if (recent.size > 10_000) recent.clear();
  return false;
}

/**
 * Public (signed-out) action behind the /contact form. Emails the message to
 * the support inbox (SUPPORT_EMAIL), with the visitor's address as Reply-To.
 * TODO(content): the clinic has no email address yet. Set SUPPORT_EMAIL to the
 * clinic's inbox once it exists; until then messages go to the Palsya inbox.
 */
export async function sendContactAction(_prev: ContactState, formData: FormData): Promise<ContactState> {
  const str = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };
  const values: ContactValues = {
    name: str("name"),
    email: str("email"),
    phone: str("phone"),
    msg: str("msg"),
    consent: str("consent") === "yes",
  };
  const lang = isLocale(str("lang")) ? str("lang") : defaultLocale;
  const fail = (error: ContactError): ContactState => ({ status: "error", error, values });

  // Honeypot: real visitors never see or fill this field. Pretend it worked.
  if (str("website")) return { status: "sent" };

  const parsed = schema.safeParse(values);
  if (!parsed.success) return fail("fill");
  const data = parsed.data;
  if (data.msg.length > MESSAGE_MAX) return fail("tooLong");
  if (!z.string().email().safeParse(data.email).success) return fail("email");
  if (data.phone && !isValidPhone(data.phone)) return fail("phone");
  if (!values.consent) return fail("consent");

  if (rateLimited(clientIp(await headers()))) return fail("rateLimited");

  try {
    await sendEmail(
      await contactMessageEmail({
        name: data.name,
        email: data.email,
        phone: data.phone || null,
        language: localeNames[lang as keyof typeof localeNames],
        message: data.msg,
      }),
    );
  } catch {
    // Never log the visitor's details or message.
    console.error("[contact] sending the message failed");
    return fail("failed");
  }

  return { status: "sent" };
}
