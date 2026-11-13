import "server-only";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { patientProfiles } from "../db/schema/users";
import { daysBetween, today } from "./assessment";

/** More than this many days without opening the programme shows the welcome-back screen. */
export const REENGAGE_DAYS = 7;

const DAY_MS = 86_400_000;
/** last_seen_at is refreshed at most this often, so normal browsing doesn't write on every page. */
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export async function getLastSeenAt(patientProfileId: string): Promise<Date | null> {
  const row = await db.query.patientProfiles.findFirst({ where: { id: patientProfileId }, columns: { lastSeenAt: true } });
  return row?.lastSeenAt ? new Date(row.lastSeenAt) : null;
}

/** True when the patient has been away long enough to see the welcome-back screen. Never true on a first visit. */
export function isReturningAfterAbsence(lastSeenAt: Date | null, now = Date.now()): boolean {
  return lastSeenAt !== null && now - lastSeenAt.getTime() > REENGAGE_DAYS * DAY_MS;
}

/** Records that the patient opened the programme now (skipped when it was already recorded within the hour). */
export async function touchLastSeen(patientProfileId: string, lastSeenAt: Date | null, force = false): Promise<void> {
  if (!force && lastSeenAt && Date.now() - lastSeenAt.getTime() < TOUCH_INTERVAL_MS) return;
  await db.update(patientProfiles).set({ lastSeenAt: new Date() }).where(eq(patientProfiles.id, patientProfileId));
}

/**
 * What the welcome-back screen says: days since the last logged session, or,
 * when none was ever logged, days since the patient was last here.
 */
export async function getAbsence(
  patientProfileId: string,
  lastSeenAt: Date,
): Promise<{ days: number; sinceSession: boolean }> {
  const lastSession = await db.query.dailySessions.findFirst({
    where: { patientProfileId },
    orderBy: { date: "desc" },
    columns: { date: true },
  });
  if (lastSession) return { days: daysBetween(lastSession.date, today()), sinceSession: true };
  return { days: Math.floor((Date.now() - lastSeenAt.getTime()) / DAY_MS), sinceSession: false };
}
