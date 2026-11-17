import "server-only";
import crypto from "node:crypto";
import { and, asc, count, desc, eq, inArray, lt } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { consentRecords } from "../db/schema/onboarding";
import { scanPhotos, scans } from "../db/schema/scans";
import { patientProfiles } from "../db/schema/users";
import type { Actor } from "./authz";
import { logAction } from "./audit";
import { can } from "./permissions";
import { deleteObjects, getObject, putObject, storageConfigured } from "./storage";

/**
 * Guided face scans: a patient uploads one photo per expression, then marks
 * the scan complete. Used by the mobile app through app/api/scans.
 *
 * Callers check that someone is signed in; every function here decides what
 * that person may do:
 *   - a patient creates, fills, completes and deletes their own scans;
 *   - the clinician assigned to the patient, and admins, may view completed scans;
 *   - anyone else gets "not_found", so a scan's existence is never revealed.
 */

export const SCAN_STEPS = ["rest", "brow", "smile", "eyes"] as const;
export type ScanStep = (typeof SCAN_STEPS)[number];
export const PHOTO_MAX_BYTES = 8 * 1024 * 1024;
/** Unfinished scans a patient may have at once; older than DRAFT_TTL_MS they are removed. */
export const SCAN_MAX_DRAFTS = 3;
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
const TAKEN_AT_MAX_AGE_MS = 7 * 86_400_000;

export type ScanError =
  | "forbidden"
  | "consent_required"
  | "storage_not_configured"
  | "not_found"
  | "too_many_drafts"
  | "invalid_body"
  | "invalid_step"
  | "invalid_image"
  | "too_large"
  | "not_draft"
  | "incomplete";
export type ScanResult<T> = { ok: true; value: T } | { ok: false; error: ScanError };

export interface ScanView {
  id: string;
  status: "draft" | "complete";
  source: "mobile" | "web";
  takenAt: Date;
  completedAt: Date | null;
  createdAt: Date;
  photos: { step: ScanStep; contentType: string; byteSize: number; url: string }[];
}

const idSchema = z.string().uuid();
const createSchema = z
  .object({ takenAt: z.string().datetime({ offset: true }).optional(), source: z.enum(["mobile", "web"]).optional() })
  .strict();

export function isScanStep(value: unknown): value is ScanStep {
  return typeof value === "string" && (SCAN_STEPS as readonly string[]).includes(value);
}

/** The image type, read from the file's first bytes (what the sender claims is ignored). */
function sniffImage(b: Uint8Array): { contentType: string; ext: string } | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { contentType: "image/jpeg", ext: "jpg" };
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length >= 8 && png.every((v, i) => b[i] === v)) return { contentType: "image/png", ext: "png" };
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { contentType: "image/webp", ext: "webp" };
  return null;
}

async function ownProfile(actor: Actor) {
  if (actor.blocked || !can(actor.role, "self:programme")) return null;
  const [profile] = await db.select({ id: patientProfiles.id }).from(patientProfiles).where(eq(patientProfiles.userId, actor.userId));
  return profile ?? null;
}

/** Has this patient agreed to photo storage? The newest consent record decides. */
export async function hasPhotoConsent(userId: string): Promise<boolean> {
  const [latest] = await db
    .select({ granted: consentRecords.granted })
    .from(consentRecords)
    .where(and(eq(consentRecords.userId, userId), eq(consentRecords.consentType, "photo_storage_analysis")))
    .orderBy(desc(consentRecords.createdAt))
    .limit(1);
  return latest?.granted === true;
}

type ScanRow = typeof scans.$inferSelect;

async function withPhotos(rows: ScanRow[]): Promise<ScanView[]> {
  if (rows.length === 0) return [];
  const photos = await db
    .select({ scanId: scanPhotos.scanId, step: scanPhotos.step, contentType: scanPhotos.contentType, byteSize: scanPhotos.byteSize })
    .from(scanPhotos)
    .where(inArray(scanPhotos.scanId, rows.map((r) => r.id)))
    .orderBy(asc(scanPhotos.createdAt));
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    source: r.source,
    takenAt: r.takenAt,
    completedAt: r.completedAt,
    createdAt: r.createdAt,
    photos: SCAN_STEPS.flatMap((step) => {
      const p = photos.find((x) => x.scanId === r.id && x.step === step);
      return p ? [{ step, contentType: p.contentType, byteSize: p.byteSize, url: `/api/scans/${r.id}/photos/${step}` }] : [];
    }),
  }));
}

async function removeScans(scanIds: string[]): Promise<void> {
  if (scanIds.length === 0) return;
  const keys = await db.select({ key: scanPhotos.storageKey }).from(scanPhotos).where(inArray(scanPhotos.scanId, scanIds));
  // Rows first: a file left behind is invisible, a row without its file is a broken photo.
  await db.delete(scans).where(inArray(scans.id, scanIds));
  await deleteObjects(keys.map((k) => k.key)).catch(() => undefined);
}

/** The patient's own scan, by id. */
async function ownScan(actor: Actor, idValue: unknown): Promise<{ profileId: string; scan: ScanRow } | null> {
  const profile = await ownProfile(actor);
  const id = idSchema.safeParse(idValue);
  if (!profile || !id.success) return null;
  const [scan] = await db.select().from(scans).where(and(eq(scans.id, id.data), eq(scans.patientProfileId, profile.id)));
  return scan ? { profileId: profile.id, scan } : null;
}

/**
 * A scan this person may look at: the patient's own (any status), or a
 * completed scan of a patient the clinician is assigned to, or any completed
 * scan for an admin. `staff` tells the caller the viewer is not the patient.
 */
async function viewableScan(actor: Actor, idValue: unknown): Promise<{ scan: ScanRow; staff: boolean } | null> {
  if (actor.blocked) return null;
  const id = idSchema.safeParse(idValue);
  if (!id.success) return null;
  const [row] = await db
    .select({ scan: scans, ownerUserId: patientProfiles.userId, clinicianId: patientProfiles.assignedClinicianId })
    .from(scans)
    .innerJoin(patientProfiles, eq(patientProfiles.id, scans.patientProfileId))
    .where(eq(scans.id, id.data));
  if (!row) return null;
  if (can(actor.role, "self:programme") && row.ownerUserId === actor.userId) return { scan: row.scan, staff: false };
  if (row.scan.status !== "complete") return null;
  if (can(actor.role, "patients:all:photos")) return { scan: row.scan, staff: true };
  if (can(actor.role, "patients:assigned:photos") && row.clinicianId === actor.userId) return { scan: row.scan, staff: true };
  return null;
}

/** The patient starts a new scan. Body: { takenAt?: ISO date-time, source?: "mobile" | "web" }. */
export async function createScan(actor: Actor, body: unknown): Promise<ScanResult<ScanView>> {
  const profile = await ownProfile(actor);
  if (!profile) return { ok: false, error: "forbidden" };
  const parsed = createSchema.safeParse(body ?? {});
  if (!parsed.success) return { ok: false, error: "invalid_body" };

  const now = Date.now();
  let takenAt = new Date(now);
  if (parsed.data.takenAt) {
    const t = new Date(parsed.data.takenAt).getTime();
    // A little clock drift on the phone is fine; a photo "from next week" is not.
    if (t > now + 5 * 60_000 || t < now - TAKEN_AT_MAX_AGE_MS) return { ok: false, error: "invalid_body" };
    takenAt = new Date(t);
  }

  if (!storageConfigured()) return { ok: false, error: "storage_not_configured" };
  if (!(await hasPhotoConsent(actor.userId))) return { ok: false, error: "consent_required" };

  const stale = await db
    .select({ id: scans.id })
    .from(scans)
    .where(and(eq(scans.patientProfileId, profile.id), eq(scans.status, "draft"), lt(scans.createdAt, new Date(now - DRAFT_TTL_MS))));
  await removeScans(stale.map((s) => s.id));

  const [{ n }] = await db
    .select({ n: count() })
    .from(scans)
    .where(and(eq(scans.patientProfileId, profile.id), eq(scans.status, "draft")));
  if (n >= SCAN_MAX_DRAFTS) return { ok: false, error: "too_many_drafts" };

  const [row] = await db
    .insert(scans)
    .values({ patientProfileId: profile.id, source: parsed.data.source ?? "mobile", takenAt })
    .returning();
  return { ok: true, value: (await withPhotos([row]))[0] };
}

/** The patient uploads (or replaces) one photo of a draft scan. */
export async function savePhoto(actor: Actor, scanId: unknown, step: unknown, bytes: Uint8Array): Promise<ScanResult<ScanView>> {
  const own = await ownScan(actor, scanId);
  if (!own) return { ok: false, error: "not_found" };
  if (!isScanStep(step)) return { ok: false, error: "invalid_step" };
  if (own.scan.status !== "draft") return { ok: false, error: "not_draft" };
  if (bytes.length > PHOTO_MAX_BYTES) return { ok: false, error: "too_large" };
  const image = sniffImage(bytes);
  if (!image) return { ok: false, error: "invalid_image" };
  if (!storageConfigured()) return { ok: false, error: "storage_not_configured" };
  if (!(await hasPhotoConsent(actor.userId))) return { ok: false, error: "consent_required" };

  const [previous] = await db
    .select({ key: scanPhotos.storageKey })
    .from(scanPhotos)
    .where(and(eq(scanPhotos.scanId, own.scan.id), eq(scanPhotos.step, step)));

  // A fresh random name per upload, so a replaced photo can never be served from an old address.
  // i18n-ignore -- storage key, never shown
  const key = `scans/${own.profileId}/${own.scan.id}/${step}-${crypto.randomBytes(8).toString("hex")}.${image.ext}`;
  await putObject(key, bytes, image.contentType);
  await db
    .insert(scanPhotos)
    .values({ scanId: own.scan.id, step, storageKey: key, contentType: image.contentType, byteSize: bytes.length })
    .onConflictDoUpdate({
      target: [scanPhotos.scanId, scanPhotos.step],
      set: { storageKey: key, contentType: image.contentType, byteSize: bytes.length, createdAt: new Date() },
    });
  if (previous) await deleteObjects([previous.key]).catch(() => undefined);

  return { ok: true, value: (await withPhotos([own.scan]))[0] };
}

/** The patient finishes a scan once all four photos are uploaded. */
export async function completeScan(actor: Actor, scanId: unknown): Promise<ScanResult<ScanView>> {
  const own = await ownScan(actor, scanId);
  if (!own) return { ok: false, error: "not_found" };
  if (own.scan.status !== "draft") return { ok: false, error: "not_draft" };

  const present = await db.select({ step: scanPhotos.step }).from(scanPhotos).where(eq(scanPhotos.scanId, own.scan.id));
  if (!SCAN_STEPS.every((s) => present.some((p) => p.step === s))) return { ok: false, error: "incomplete" };

  const [row] = await db
    .update(scans)
    .set({ status: "complete", completedAt: new Date() })
    .where(and(eq(scans.id, own.scan.id), eq(scans.status, "draft")))
    .returning();
  if (!row) return { ok: false, error: "not_draft" };

  await logAction(actor.userId, "scan_completed", { type: "scan", id: row.id }, { source: row.source });
  return { ok: true, value: (await withPhotos([row]))[0] };
}

/** The signed-in patient's scans, newest first (drafts included). */
export async function listOwnScans(actor: Actor): Promise<ScanView[] | null> {
  const profile = await ownProfile(actor);
  if (!profile) return null;
  const rows = await db.select().from(scans).where(eq(scans.patientProfileId, profile.id)).orderBy(desc(scans.takenAt)).limit(200);
  return withPhotos(rows);
}

/** A patient's completed scans, for their assigned clinician or an admin. Null when this person may not see them. */
export async function listPatientScans(actor: Actor, patientProfileId: unknown): Promise<ScanView[] | null> {
  if (actor.blocked) return null;
  const id = idSchema.safeParse(patientProfileId);
  if (!id.success) return null;
  const [profile] = await db
    .select({ id: patientProfiles.id, clinicianId: patientProfiles.assignedClinicianId })
    .from(patientProfiles)
    .where(eq(patientProfiles.id, id.data));
  if (!profile) return null;
  const allowed =
    can(actor.role, "patients:all:photos") || (can(actor.role, "patients:assigned:photos") && profile.clinicianId === actor.userId);
  if (!allowed) return null;
  const rows = await db
    .select()
    .from(scans)
    .where(and(eq(scans.patientProfileId, profile.id), eq(scans.status, "complete")))
    .orderBy(desc(scans.takenAt))
    .limit(200);
  return withPhotos(rows);
}

export async function getScan(actor: Actor, scanId: unknown): Promise<ScanView | null> {
  const found = await viewableScan(actor, scanId);
  return found ? (await withPhotos([found.scan]))[0] : null;
}

/** One photo's bytes. A clinician or admin opening a photo is written to the audit log. */
export async function readPhoto(
  actor: Actor,
  scanId: unknown,
  step: unknown,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (!isScanStep(step)) return null;
  const found = await viewableScan(actor, scanId);
  if (!found) return null;
  const [photo] = await db
    .select({ key: scanPhotos.storageKey, contentType: scanPhotos.contentType })
    .from(scanPhotos)
    .where(and(eq(scanPhotos.scanId, found.scan.id), eq(scanPhotos.step, step)));
  if (!photo || !storageConfigured()) return null;
  const bytes = await getObject(photo.key);
  if (!bytes) return null;

  if (found.staff) {
    await logAction(actor.userId, "scan_photo_viewed", { type: "scan", id: found.scan.id }, {
      step,
      patientProfileId: found.scan.patientProfileId,
    });
  }
  return { bytes, contentType: photo.contentType };
}

/** The patient deletes one of their scans, files included. */
export async function deleteScan(actor: Actor, scanId: unknown): Promise<ScanResult<null>> {
  const own = await ownScan(actor, scanId);
  if (!own) return { ok: false, error: "not_found" };
  await removeScans([own.scan.id]);
  await logAction(actor.userId, "scan_deleted", { type: "scan", id: own.scan.id }, { status: own.scan.status });
  return { ok: true, value: null };
}

/** HTTP status for each error, shared by the routes under app/api/scans. */
export const SCAN_ERROR_STATUS: Record<ScanError, number> = {
  forbidden: 403,
  consent_required: 403,
  storage_not_configured: 503,
  not_found: 404,
  too_many_drafts: 409,
  invalid_body: 400,
  invalid_step: 400,
  invalid_image: 415,
  too_large: 413,
  not_draft: 409,
  incomplete: 409,
};
