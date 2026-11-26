import "server-only";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { accountDuplicateFlags } from "../db/schema/duplicates";
import { subscriptions } from "../db/schema/subscriptions";
import { users } from "../db/schema/users";
import type { Actor } from "./authz";
import { logAction } from "./audit";
import { can } from "./permissions";

/**
 * Possible duplicate accounts: the same person signing up again (usually for
 * another free trial) with a different email address. There is no ID number,
 * so two signals are used, and an admin decides. Nothing is blocked here.
 *
 *   email — the same address once "+tags" (and, for Gmail, dots) are removed
 *   card  — the same card (Stripe's card fingerprint) on another account
 *
 * No IP addresses or device fingerprints: health data, GDPR data minimisation.
 */

/** jane.doe+trial2@GMail.com → janedoe@gmail.com; other providers keep dots. */
export function normalizeEmail(email: string): string {
  const [rawLocal, rawDomain = ""] = email.trim().toLowerCase().split("@");
  let domain = rawDomain;
  let local = rawLocal.replace(/\+.*$/, "");
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return `${local}@${domain}`;
}

/** The same normalisation in SQL, for comparing against stored emails. */
const localPartSql = sql`split_part(split_part(lower(trim(${users.email})), '@', 1), '+', 1)`;
const domainSql = sql`split_part(lower(trim(${users.email})), '@', 2)`;
const normalizedEmailSql = sql<string>`(
  case when ${domainSql} in ('gmail.com', 'googlemail.com')
    then replace(${localPartSql}, '.', '') || '@gmail.com'
    else ${localPartSql} || '@' || ${domainSql}
  end)`;

async function insertFlags(userId: string, otherUserIds: string[], reason: "email" | "card") {
  const others = [...new Set(otherUserIds)].filter((id) => id !== userId);
  if (!others.length) return;
  await db
    .insert(accountDuplicateFlags)
    .values(others.map((otherUserId) => ({ userId, otherUserId, reason })))
    .onConflictDoNothing();
}

/** Flags other patient accounts whose email normalises to the same address. Called when a trial starts. */
export async function flagSameEmail(clerkUserId: string): Promise<void> {
  const me = await db.query.users.findFirst({ where: { clerkUserId } });
  if (!me || me.role !== "patient") return;
  const target = normalizeEmail(me.email);
  const matches = await db
    .select({ id: users.id })
    .from(users)
    .where(and(ne(users.id, me.id), eq(users.role, "patient"), isNull(users.deletedAt), sql`${normalizedEmailSql} = ${target}`));
  await insertFlags(me.id, matches.map((m) => m.id), "email");
}

/** Flags other patients whose subscription has the same card. Called by lib/billing/sync.ts when a card is saved. */
export async function flagSameCard(clerkUserId: string, fingerprint: string): Promise<void> {
  const rows = await db
    .select({ clerkUserId: subscriptions.clerkUserId })
    .from(subscriptions)
    .where(and(eq(subscriptions.cardFingerprint, fingerprint), ne(subscriptions.clerkUserId, clerkUserId)));
  if (!rows.length) return;
  const people = await db
    .select({ id: users.id, clerkUserId: users.clerkUserId })
    .from(users)
    .where(inArray(users.clerkUserId, [clerkUserId, ...rows.map((r) => r.clerkUserId)]));
  const me = people.find((p) => p.clerkUserId === clerkUserId);
  if (!me) return;
  await insertFlags(me.id, people.filter((p) => p.id !== me.id).map((p) => p.id), "card");
}

export interface OpenDuplicateFlag {
  id: string;
  reason: "email" | "card";
  otherUserId: string;
  otherEmail: string;
  otherName: string;
}

/** Unresolved flags per user (either side of the pair), for /admin/users. */
export async function openFlagsByUser(): Promise<Map<string, OpenDuplicateFlag[]>> {
  const rows = await db
    .select({
      id: accountDuplicateFlags.id,
      reason: accountDuplicateFlags.reason,
      userId: accountDuplicateFlags.userId,
      otherUserId: accountDuplicateFlags.otherUserId,
    })
    .from(accountDuplicateFlags)
    .where(isNull(accountDuplicateFlags.resolvedAt));
  const map = new Map<string, OpenDuplicateFlag[]>();
  if (!rows.length) return map;

  const ids = [...new Set(rows.flatMap((r) => [r.userId, r.otherUserId]))];
  const people = new Map(
    (await db.select({ id: users.id, email: users.email, fullName: users.fullName }).from(users).where(inArray(users.id, ids))).map(
      (p) => [p.id, p],
    ),
  );
  const add = (owner: string, other: string, r: (typeof rows)[number]) => {
    const p = people.get(other);
    if (!p) return;
    const list = map.get(owner) ?? [];
    list.push({ id: r.id, reason: r.reason, otherUserId: other, otherEmail: p.email, otherName: p.fullName });
    map.set(owner, list);
  };
  for (const r of rows) {
    add(r.userId, r.otherUserId, r);
    add(r.otherUserId, r.userId, r);
  }
  return map;
}

/** An admin decided the two accounts are different people. */
export async function resolveDuplicateFlag(actor: Actor, flagIdValue: unknown): Promise<{ ok: boolean }> {
  if (actor.blocked || !can(actor.role, "users:duplicates")) return { ok: false };
  const parsed = z.string().uuid().safeParse(flagIdValue);
  if (!parsed.success) return { ok: false };

  const [row] = await db
    .update(accountDuplicateFlags)
    .set({ resolvedAt: new Date(), resolvedBy: actor.userId })
    .where(and(eq(accountDuplicateFlags.id, parsed.data), isNull(accountDuplicateFlags.resolvedAt)))
    .returning({ userId: accountDuplicateFlags.userId, otherUserId: accountDuplicateFlags.otherUserId, reason: accountDuplicateFlags.reason });
  if (!row) return { ok: false };

  await logAction(actor.userId, "duplicate_flag_resolved", { type: "user", id: row.userId }, {
    otherUserId: row.otherUserId,
    reason: row.reason,
  });
  return { ok: true };
}
