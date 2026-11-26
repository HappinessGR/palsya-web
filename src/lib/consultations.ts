import "server-only";
import { and, asc, eq, gt, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { consultations } from "../db/schema/consultations";
import { patientProfiles, users } from "../db/schema/users";
import type { Actor } from "./authz";
import { logAction } from "./audit";
import { can } from "./permissions";
import { storedStage } from "../../app/lib/programme";
import { getEntitlements } from "../../lib/billing/entitlements";

/**
 * Consultation booking. A patient asks their assigned clinician for a call at
 * a time; the clinician accepts, declines or proposes another time; the
 * patient accepts a proposed time or cancels.
 *
 * Callers check the permission first (authorizeAction); every function here
 * checks it again and scopes each read and write to the signed-in person:
 * a patient to their own profile, a clinician to calls booked with them.
 */

export const CONSULT_NOTE_MAX = 1000;
/** A patient may have this many calls waiting or upcoming at once. */
export const CONSULT_MAX_OPEN = 3;
const MIN_LEAD_MS = 60 * 60 * 1000; // at least an hour from now
const MAX_AHEAD_MS = 120 * 86_400_000; // at most ~4 months ahead

export type ConsultationStatus = (typeof consultations.$inferSelect)["status"];
export type ConsultError =
  | "forbidden"
  | "no_clinician"
  | "invalid_time"
  | "invalid_note"
  | "too_many"
  | "not_found"
  | "plan_required" // the trial and the App plan include no calls
  | "plan_limit"; // the plan's included calls for this period are used up
export type ConsultResult = { ok: true } | { ok: false; error: ConsultError };

const noteSchema = z
  .string()
  .trim()
  .max(CONSULT_NOTE_MAX)
  .transform((s) => s || null);
const idSchema = z.string().uuid();

/** An ISO date-time (the browser sends UTC) inside the bookable window, otherwise null. */
function parseWhen(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const when = new Date(value);
  const t = when.getTime();
  if (Number.isNaN(t)) return null;
  const now = Date.now();
  return t >= now + MIN_LEAD_MS && t <= now + MAX_AHEAD_MS ? when : null;
}

function parseNote(value: unknown): { ok: true; note: string | null } | { ok: false } {
  const parsed = noteSchema.safeParse(typeof value === "string" ? value : "");
  return parsed.success ? { ok: true, note: parsed.data } : { ok: false };
}

/**
 * The current time for pages that sort calls into upcoming and past. A plain
 * helper so Date.now() isn't called in a component body (React purity lint).
 */
export function nowMs(): number {
  return Date.now();
}

const OPEN: ConsultationStatus[] = ["requested", "confirmed", "reschedule_proposed"];

async function patientProfileOf(actor: Actor) {
  if (actor.blocked || !can(actor.role, "self:programme")) return null;
  const [profile] = await db
    .select({ id: patientProfiles.id, assignedClinicianId: patientProfiles.assignedClinicianId })
    .from(patientProfiles)
    .where(eq(patientProfiles.userId, actor.userId));
  return profile ?? null;
}

export interface PatientConsultation {
  id: string;
  status: ConsultationStatus;
  scheduledAt: Date;
  patientNote: string | null;
  clinicianNote: string | null;
  clinicianName: string;
}

/** The signed-in patient's consultations, soonest first. */
export async function listPatientConsultations(actor: Actor): Promise<PatientConsultation[]> {
  const profile = await patientProfileOf(actor);
  if (!profile) return [];
  return db
    .select({
      id: consultations.id,
      status: consultations.status,
      scheduledAt: consultations.scheduledAt,
      patientNote: consultations.patientNote,
      clinicianNote: consultations.clinicianNote,
      clinicianName: users.fullName,
    })
    .from(consultations)
    .innerJoin(users, eq(users.id, consultations.clinicianId))
    .where(eq(consultations.patientProfileId, profile.id))
    .orderBy(asc(consultations.scheduledAt));
}

/** The patient asks their assigned clinician for a call. */
export async function requestConsultation(actor: Actor, whenValue: unknown, noteValue: unknown): Promise<ConsultResult> {
  const profile = await patientProfileOf(actor);
  if (!profile) return { ok: false, error: "forbidden" };

  // Calls are part of the paid Guided/Supported plans, up to the number they include.
  const ent = await getEntitlements(actor.clerkUserId);
  if (!ent.features.includes("consults") || ent.consults.included === 0) return { ok: false, error: "plan_required" };
  if (ent.consults.remaining <= 0) return { ok: false, error: "plan_limit" };

  const when = parseWhen(whenValue);
  if (!when) return { ok: false, error: "invalid_time" };
  const note = parseNote(noteValue);
  if (!note.ok) return { ok: false, error: "invalid_note" };

  // The clinician comes from the patient's own record, never from the form.
  if (!profile.assignedClinicianId) return { ok: false, error: "no_clinician" };
  const [clinician] = await db
    .select({ id: users.id, status: users.status, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, profile.assignedClinicianId));
  if (!clinician || clinician.deletedAt || clinician.status === "suspended") return { ok: false, error: "no_clinician" };

  const [{ n }] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(consultations)
    .where(
      and(
        eq(consultations.patientProfileId, profile.id),
        inArray(consultations.status, OPEN),
        gt(consultations.scheduledAt, new Date()),
      ),
    );
  if (n >= CONSULT_MAX_OPEN) return { ok: false, error: "too_many" };

  const [row] = await db
    .insert(consultations)
    .values({ patientProfileId: profile.id, clinicianId: clinician.id, scheduledAt: when, patientNote: note.note })
    .returning({ id: consultations.id });

  await logAction(actor.userId, "consultation_requested", { type: "consultation", id: row.id }, {
    clinicianId: clinician.id,
    scheduledAt: when.toISOString(),
  });
  return { ok: true };
}

/** The patient accepts the clinician's proposed time, or cancels a call. */
export async function patientRespond(actor: Actor, idValue: unknown, intent: "accept" | "cancel"): Promise<ConsultResult> {
  const profile = await patientProfileOf(actor);
  if (!profile) return { ok: false, error: "forbidden" };
  const id = idSchema.safeParse(idValue);
  if (!id.success) return { ok: false, error: "not_found" };

  const now = new Date();
  const from: ConsultationStatus[] = intent === "accept" ? ["reschedule_proposed"] : OPEN;
  const to: ConsultationStatus = intent === "accept" ? "confirmed" : "cancelled";
  const [row] = await db
    .update(consultations)
    .set({ status: to, updatedAt: now })
    .where(
      and(
        eq(consultations.id, id.data),
        eq(consultations.patientProfileId, profile.id),
        inArray(consultations.status, from),
        gt(consultations.scheduledAt, now),
      ),
    )
    .returning({ id: consultations.id });
  if (!row) return { ok: false, error: "not_found" };

  await logAction(actor.userId, "consultation_updated", { type: "consultation", id: row.id }, { by: "patient", to });
  return { ok: true };
}

export interface ClinicianConsultation {
  id: string;
  status: ConsultationStatus;
  scheduledAt: Date;
  patientNote: string | null;
  clinicianNote: string | null;
  patientProfileId: string;
  patientName: string;
  stage: number | null;
}

/** Every consultation booked with the signed-in clinician, soonest first. */
export async function listClinicianConsultations(actor: Actor): Promise<ClinicianConsultation[]> {
  if (actor.blocked || !can(actor.role, "patients:assigned:consultations")) return [];
  const rows = await db
    .select({
      id: consultations.id,
      status: consultations.status,
      scheduledAt: consultations.scheduledAt,
      patientNote: consultations.patientNote,
      clinicianNote: consultations.clinicianNote,
      patientProfileId: patientProfiles.id,
      patientName: users.fullName,
      stage: patientProfiles.phase,
    })
    .from(consultations)
    .innerJoin(patientProfiles, eq(patientProfiles.id, consultations.patientProfileId))
    .innerJoin(users, eq(users.id, patientProfiles.userId))
    .where(eq(consultations.clinicianId, actor.userId))
    .orderBy(asc(consultations.scheduledAt));
  return rows.map((r) => ({ ...r, stage: storedStage(r.stage) }));
}

/**
 * The clinician answers a call booked with them:
 *   accept      a request becomes confirmed
 *   decline     a request, a confirmed call or their own proposal becomes declined
 *   reschedule  any open call gets a new time, which the patient then accepts or cancels
 */
export async function clinicianRespond(
  actor: Actor,
  idValue: unknown,
  intent: "accept" | "decline" | "reschedule",
  whenValue: unknown,
  noteValue: unknown,
): Promise<ConsultResult> {
  if (actor.blocked || !can(actor.role, "patients:assigned:consultations")) return { ok: false, error: "forbidden" };
  const id = idSchema.safeParse(idValue);
  if (!id.success) return { ok: false, error: "not_found" };
  const note = parseNote(noteValue);
  if (!note.ok) return { ok: false, error: "invalid_note" };

  const now = new Date();
  const set: Partial<typeof consultations.$inferInsert> = { respondedAt: now, updatedAt: now, clinicianNote: note.note };
  let from: ConsultationStatus[];
  if (intent === "accept") {
    from = ["requested"];
    set.status = "confirmed";
  } else if (intent === "decline") {
    from = OPEN;
    set.status = "declined";
  } else {
    const when = parseWhen(whenValue);
    if (!when) return { ok: false, error: "invalid_time" };
    from = OPEN;
    set.status = "reschedule_proposed";
    set.scheduledAt = when;
  }

  const [row] = await db
    .update(consultations)
    .set(set)
    .where(
      and(
        eq(consultations.id, id.data),
        // Only calls booked with this clinician; a request whose time has
        // passed can still be declined or moved, a past confirmed call cannot.
        eq(consultations.clinicianId, actor.userId),
        inArray(consultations.status, from),
        or(gt(consultations.scheduledAt, now), eq(consultations.status, "requested")),
      ),
    )
    .returning({ id: consultations.id, patientProfileId: consultations.patientProfileId });
  if (!row) return { ok: false, error: "not_found" };

  await logAction(actor.userId, "consultation_updated", { type: "consultation", id: row.id }, {
    by: "clinician",
    to: set.status,
    patientProfileId: row.patientProfileId,
    ...(set.scheduledAt ? { scheduledAt: set.scheduledAt.toISOString() } : {}),
  });
  return { ok: true };
}
