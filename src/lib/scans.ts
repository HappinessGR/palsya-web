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
import { SCAN_STEPS, type ScanStep } from "./scan-steps";
import { can } from "./permissions";
import {
  copyObject,
  deleteObjects,
  deletePrefix,
  headObject,
  presignGet,
  presignPut,
  readHead,
  StorageError,
  storageConfigured,
} from "./storage";

/**
 * Guided face scans: a patient takes one photo per expression, then marks the
 * scan complete. Used by the mobile app through app/api/scans (docs/scan-api.md).
 *
 * Photos never pass through our server:
 *   1. createUploadUrl: a presigned PUT to a `pending/` key in storage (5 minutes)
 *   2. the app uploads the file straight to storage
 *   3. confirmPhoto: we check the stored file's size and real type, copy it
 *      inside storage to its final `scans/` key and record it.
 * Storage runs no lifecycle rules, so unconfirmed `pending/` files are removed
 * here: when the scan is completed or deleted, and when a draft goes stale.
 * Photos are viewed through presigned GET URLs (5 minutes).
 *
 * Callers check that someone is signed in; every function here decides what
 * that person may do:
 *   - a patient creates, fills, completes and deletes their own scans;
 *   - the clinician assigned to the patient, and admins, may view completed scans;
 *   - anyone else gets "not_found", so a scan's existence is never revealed.
 *
 * Never log storage keys, URLs or image bytes.
 */

export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
/** Upload and view links expire after this many seconds. */
export const UPLOAD_URL_TTL_S = 5 * 60;
export const VIEW_URL_TTL_S = 5 * 60;
/** Unfinished scans a patient may have at once; older than DRAFT_TTL_MS they are removed. */
export const SCAN_MAX_DRAFTS = 3;
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
const TAKEN_AT_MAX_AGE_MS = 7 * 86_400_000;

/** The accepted photo types and the file extension each is stored under. */
export const PHOTO_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic" } as const;
type PhotoType = keyof typeof PHOTO_TYPES;
const EXT_TYPE: Record<string, PhotoType> = { jpg: "image/jpeg", png: "image/png", heic: "image/heic" };

export type ScanError =
  | "forbidden"
  | "consent_required"
  | "storage_not_configured"
  | "storage_unavailable"
  | "not_found"
  | "too_many_drafts"
  | "invalid_body"
  | "invalid_step"
  | "invalid_image"
  | "too_large"
  | "upload_not_found"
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
  photos: { step: ScanStep; contentType: string; byteSize: number; url: string; urlExpiresAt: Date }[];
}

export interface UploadTicket {
  uploadUrl: string;
  method: "PUT";
  headers: { "Content-Type": string };
  uploadKey: string;
  expiresAt: Date;
}

const idSchema = z.string().uuid();
const createSchema = z
  .object({ takenAt: z.string().datetime({ offset: true }).optional(), source: z.enum(["mobile", "web"]).optional() })
  .strict();
const uploadUrlSchema = z
  .object({
    scanId: z.string(),
    step: z.string(),
    contentType: z.string(),
    byteSize: z.number().int().positive(),
  })
  .strict();
const confirmSchema = z.object({ uploadKey: z.string().max(300) }).strict();
/** The file name part of an upload key: `<step>-<32 hex>.<ext>`. */
const UPLOAD_NAME = new RegExp(`^(${SCAN_STEPS.join("|")})-([0-9a-f]{32})\\.(jpg|png|heic)$`);

export function isScanStep(value: unknown): value is ScanStep {
  return typeof value === "string" && (SCAN_STEPS as readonly string[]).includes(value);
}

function isPhotoType(value: string): value is PhotoType {
  return Object.prototype.hasOwnProperty.call(PHOTO_TYPES, value);
}

/** Bytes needed by sniffImage. */
const SNIFF_BYTES = 64;

/** The image type, read from the file's first bytes (what the sender claims is not trusted). */
export function sniffImage(b: Uint8Array): PhotoType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length >= 8 && png.every((v, i) => b[i] === v)) return "image/png";
  // HEIC: an ISO-BMFF "ftyp" box first, with a HEIF image brand.
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length >= 12 && ascii(4, 8) === "ftyp") {
    const boxSize = Math.min(((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0, b.length);
    const major = ascii(8, 12);
    const brands = [major];
    for (let i = 16; i + 4 <= boxSize; i += 4) brands.push(ascii(i, i + 4));
    const heic = ["heic", "heix", "heim", "heis", "hevc", "hevx"];
    if (heic.includes(major)) return "image/heic";
    if ((major === "mif1" || major === "msf1") && brands.some((x) => heic.includes(x))) return "image/heic";
  }
  return null;
}

/** Runs a storage-backed operation; a failed storage call becomes "storage_unavailable". */
async function guarded<T>(fn: () => Promise<ScanResult<T>>): Promise<ScanResult<T>> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof StorageError) {
      // The code only: never the key or URL.
      console.error(`[scans] ${e.message}`);
      return { ok: false, error: "storage_unavailable" };
    }
    throw e;
  }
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

/** Scans with their photos, each with a fresh signed view URL. */
async function withPhotos(rows: ScanRow[]): Promise<ScanView[]> {
  if (rows.length === 0) return [];
  const photos = await db
    .select({
      scanId: scanPhotos.scanId,
      step: scanPhotos.step,
      key: scanPhotos.storageKey,
      contentType: scanPhotos.contentType,
      byteSize: scanPhotos.byteSize,
    })
    .from(scanPhotos)
    .where(inArray(scanPhotos.scanId, rows.map((r) => r.id)))
    .orderBy(asc(scanPhotos.createdAt));
  const urlExpiresAt = new Date(Date.now() + VIEW_URL_TTL_S * 1000);
  const canSign = storageConfigured();
  return Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      status: r.status,
      source: r.source,
      takenAt: r.takenAt,
      completedAt: r.completedAt,
      createdAt: r.createdAt,
      photos: (
        await Promise.all(
          SCAN_STEPS.map(async (step) => {
            const p = photos.find((x) => x.scanId === r.id && x.step === step);
            if (!p || !canSign) return [];
            const url = await presignGet(p.key, p.contentType, VIEW_URL_TTL_S);
            return [{ step, contentType: p.contentType, byteSize: p.byteSize, url, urlExpiresAt }];
          }),
        )
      ).flat(),
    })),
  );
}

/** Every file of a scan: its photos and any upload that was never confirmed. */
function scanPrefixes(profileId: string, scanId: string): string[] {
  // i18n-ignore -- storage key prefixes, never shown
  return [`scans/${profileId}/${scanId}/`, `pending/${profileId}/${scanId}/`];
}

/**
 * Removes scans: the files first, then the rows. If storage fails, the rows
 * stay so the deletion can be retried (GDPR: no photo may outlive its record).
 */
async function removeScans(profileId: string, scanIds: string[]): Promise<void> {
  for (const id of scanIds) {
    for (const prefix of scanPrefixes(profileId, id)) await deletePrefix(prefix);
  }
  if (scanIds.length > 0) await db.delete(scans).where(inArray(scans.id, scanIds));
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

  return guarded(async () => {
    const stale = await db
      .select({ id: scans.id })
      .from(scans)
      .where(and(eq(scans.patientProfileId, profile.id), eq(scans.status, "draft"), lt(scans.createdAt, new Date(now - DRAFT_TTL_MS))));
    await removeScans(profile.id, stale.map((s) => s.id));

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
  });
}

/**
 * Step 1 of a photo upload: a presigned URL the app PUTs the file to.
 * Body: { scanId, step, contentType: image/jpeg | image/png | image/heic, byteSize }.
 */
export async function createUploadUrl(actor: Actor, body: unknown): Promise<ScanResult<UploadTicket>> {
  if (!(await ownProfile(actor))) return { ok: false, error: "forbidden" };
  const parsed = uploadUrlSchema.safeParse(body);
  if (!parsed.success) return { ok: false, error: "invalid_body" };
  const { scanId, step, contentType, byteSize } = parsed.data;

  const own = await ownScan(actor, scanId);
  if (!own) return { ok: false, error: "not_found" };
  if (!isScanStep(step)) return { ok: false, error: "invalid_step" };
  if (own.scan.status !== "draft") return { ok: false, error: "not_draft" };
  if (!isPhotoType(contentType)) return { ok: false, error: "invalid_image" };
  if (byteSize > PHOTO_MAX_BYTES) return { ok: false, error: "too_large" };
  if (!storageConfigured()) return { ok: false, error: "storage_not_configured" };
  if (!(await hasPhotoConsent(actor.userId))) return { ok: false, error: "consent_required" };

  return guarded(async () => {
    // A fresh random name per upload, so a replaced photo never reuses an old address.
    // i18n-ignore -- storage key, never shown
    const uploadKey = `pending/${own.profileId}/${own.scan.id}/${step}-${crypto.randomBytes(16).toString("hex")}.${PHOTO_TYPES[contentType]}`;
    const uploadUrl = await presignPut(uploadKey, contentType, byteSize, UPLOAD_URL_TTL_S);
    return {
      ok: true,
      value: {
        uploadUrl,
        method: "PUT",
        headers: { "Content-Type": contentType },
        uploadKey,
        expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_S * 1000),
      },
    };
  });
}

/**
 * Step 3 of a photo upload: the app has PUT the file; check it and add it to
 * the scan. Uploading a step again replaces that photo. Body: { uploadKey }.
 */
export async function confirmPhoto(actor: Actor, scanId: unknown, body: unknown): Promise<ScanResult<ScanView>> {
  const own = await ownScan(actor, scanId);
  if (!own) return { ok: false, error: "not_found" };
  if (own.scan.status !== "draft") return { ok: false, error: "not_draft" };
  const parsed = confirmSchema.safeParse(body);
  if (!parsed.success) return { ok: false, error: "invalid_body" };

  // Only a key we could have issued for this patient's scan is accepted.
  const prefix = `pending/${own.profileId}/${own.scan.id}/`;
  const name = parsed.data.uploadKey.startsWith(prefix) ? parsed.data.uploadKey.slice(prefix.length) : "";
  const m = UPLOAD_NAME.exec(name);
  if (!m) return { ok: false, error: "invalid_body" };
  const [, step, rand, ext] = m as unknown as [string, ScanStep, string, string];
  const pendingKey = parsed.data.uploadKey;

  if (!storageConfigured()) return { ok: false, error: "storage_not_configured" };

  return guarded(async () => {
    if (!(await hasPhotoConsent(actor.userId))) {
      await deleteObjects([pendingKey]);
      return { ok: false, error: "consent_required" };
    }

    const head = await headObject(pendingKey);
    if (!head) return { ok: false, error: "upload_not_found" };
    if (head.byteSize > PHOTO_MAX_BYTES) {
      await deleteObjects([pendingKey]);
      return { ok: false, error: "too_large" };
    }
    const first = await readHead(pendingKey, SNIFF_BYTES);
    const contentType = first ? sniffImage(first) : null;
    if (!contentType || contentType !== EXT_TYPE[ext]) {
      await deleteObjects([pendingKey]);
      return { ok: false, error: "invalid_image" };
    }

    // i18n-ignore -- storage key, never shown
    const finalKey = `scans/${own.profileId}/${own.scan.id}/${step}-${rand}.${ext}`;
    await copyObject(pendingKey, finalKey, contentType);
    await deleteObjects([pendingKey]);

    const [previous] = await db
      .select({ key: scanPhotos.storageKey })
      .from(scanPhotos)
      .where(and(eq(scanPhotos.scanId, own.scan.id), eq(scanPhotos.step, step)));
    try {
      await db
        .insert(scanPhotos)
        .values({ scanId: own.scan.id, step, storageKey: finalKey, contentType, byteSize: head.byteSize })
        .onConflictDoUpdate({
          target: [scanPhotos.scanId, scanPhotos.step],
          set: { storageKey: finalKey, contentType, byteSize: head.byteSize, createdAt: new Date() },
        });
    } catch (e) {
      // The scan was deleted meanwhile: don't leave its photo behind.
      await deleteObjects([finalKey]);
      throw e;
    }
    if (previous && previous.key !== finalKey) await deleteObjects([previous.key]);

    const [fresh] = await db.select().from(scans).where(eq(scans.id, own.scan.id));
    if (!fresh) return { ok: false, error: "not_found" };
    return { ok: true, value: (await withPhotos([fresh]))[0] };
  });
}

/** The patient finishes a scan once every step has a photo. */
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
  try {
    // Uploads that were never confirmed: the scan can't take photos any more.
    await deletePrefix(scanPrefixes(own.profileId, row.id)[1]);
  } catch (e) {
    if (!(e instanceof StorageError)) throw e;
    console.error(`[scans] ${e.message}`); // the scan is complete either way
  }
  return guarded(async () => ({ ok: true, value: (await withPhotos([row]))[0] }));
}

/** The signed-in patient's scans, newest first (drafts included). */
export async function listOwnScans(actor: Actor): Promise<ScanResult<ScanView[]>> {
  const profile = await ownProfile(actor);
  if (!profile) return { ok: false, error: "forbidden" };
  const rows = await db.select().from(scans).where(eq(scans.patientProfileId, profile.id)).orderBy(desc(scans.takenAt)).limit(200);
  return guarded(async () => ({ ok: true, value: await withPhotos(rows) }));
}

/**
 * A patient's completed scans, for their assigned clinician or an admin.
 * Handing out the view links is written to the audit log.
 */
export async function listPatientScans(actor: Actor, patientProfileId: unknown): Promise<ScanResult<ScanView[]>> {
  if (actor.blocked) return { ok: false, error: "not_found" };
  const id = idSchema.safeParse(patientProfileId);
  if (!id.success) return { ok: false, error: "not_found" };
  const [profile] = await db
    .select({ id: patientProfiles.id, clinicianId: patientProfiles.assignedClinicianId })
    .from(patientProfiles)
    .where(eq(patientProfiles.id, id.data));
  if (!profile) return { ok: false, error: "not_found" };
  const allowed =
    can(actor.role, "patients:all:photos") || (can(actor.role, "patients:assigned:photos") && profile.clinicianId === actor.userId);
  if (!allowed) return { ok: false, error: "not_found" };
  const rows = await db
    .select()
    .from(scans)
    .where(and(eq(scans.patientProfileId, profile.id), eq(scans.status, "complete")))
    .orderBy(desc(scans.takenAt))
    .limit(200);
  return guarded(async () => {
    const value = await withPhotos(rows);
    const photoCount = value.reduce((n, s) => n + s.photos.length, 0);
    if (photoCount > 0) {
      await logAction(actor.userId, "scan_photo_links_issued", { type: "patient", id: profile.id }, {
        scanIds: value.map((s) => s.id),
        photoCount,
      });
    }
    return { ok: true, value };
  });
}

/** One scan with view links. A clinician or admin getting the links is written to the audit log. */
export async function getScan(actor: Actor, scanId: unknown): Promise<ScanResult<ScanView>> {
  const found = await viewableScan(actor, scanId);
  if (!found) return { ok: false, error: "not_found" };
  return guarded(async () => {
    const [view] = await withPhotos([found.scan]);
    if (found.staff && view.photos.length > 0) {
      await logAction(actor.userId, "scan_photo_links_issued", { type: "scan", id: found.scan.id }, {
        patientProfileId: found.scan.patientProfileId,
        photoCount: view.photos.length,
      });
    }
    return { ok: true, value: view };
  });
}

/** The patient deletes one of their scans: every file in storage, then the rows. */
export async function deleteScan(actor: Actor, scanId: unknown): Promise<ScanResult<null>> {
  const own = await ownScan(actor, scanId);
  if (!own) return { ok: false, error: "not_found" };
  if (!storageConfigured()) return { ok: false, error: "storage_not_configured" };
  return guarded(async () => {
    await removeScans(own.profileId, [own.scan.id]);
    await logAction(actor.userId, "scan_deleted", { type: "scan", id: own.scan.id }, { status: own.scan.status });
    return { ok: true, value: null };
  });
}

/** HTTP status for each error, shared by the routes under app/api/scans. */
export const SCAN_ERROR_STATUS: Record<ScanError, number> = {
  forbidden: 403,
  consent_required: 403,
  storage_not_configured: 503,
  storage_unavailable: 503,
  not_found: 404,
  too_many_drafts: 409,
  invalid_body: 400,
  invalid_step: 400,
  invalid_image: 415,
  too_large: 413,
  upload_not_found: 409,
  not_draft: 409,
  incomplete: 409,
};
