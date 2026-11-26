import "server-only";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { actionTypes, activityLog } from "../db/schema/activity";

/** Codes seeded into action_types by the migrations under drizzle/ (roles_audit_password_reset, site_text_overrides, password_reset_sent, consultations, scans, billing_card_portal, scan_photo_links, trial_limits_duplicates). */
export type AuditAction =
  | "role_changed"
  | "user_invited"
  | "invitation_revoked"
  | "patient_assigned"
  | "user_deactivated"
  | "user_reactivated"
  | "patient_stage_changed"
  | "clinician_note_added"
  | "password_reset_requested"
  | "password_reset_completed"
  | "password_reset_sent"
  | "user_demoted_self_registered"
  | "site_text_draft_saved"
  | "site_text_published"
  | "site_text_reverted"
  | "consultation_requested"
  | "consultation_updated"
  | "scan_completed"
  | "scan_deleted"
  | "scan_photo_viewed" // no longer written (photos were served through the server)
  | "scan_photo_links_issued"
  | "billing_card_added"
  | "billing_portal_opened"
  | "billing_trial_ended_early"
  | "duplicate_flag_resolved";

const actionTypeIds = new Map<string, number>();

async function actionTypeId(code: AuditAction): Promise<number> {
  const cached = actionTypeIds.get(code);
  if (cached) return cached;
  const [row] = await db.select({ id: actionTypes.id }).from(actionTypes).where(eq(actionTypes.code, code));
  if (!row) throw new Error(`Unknown audit action type "${code}" — is the migration applied?`);
  actionTypeIds.set(code, row.id);
  return row.id;
}

/**
 * Appends one row to activity_log: who (actorUserId, null for anonymous
 * requests such as a password-reset request), what (action + target), when
 * (created_at) and the details (before/after values etc.) in metadata.
 */
export async function logAction(
  actorUserId: string | null,
  action: AuditAction,
  target: { type: string; id?: string | null } | null,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await db.insert(activityLog).values({
    userId: actorUserId,
    actionTypeId: await actionTypeId(action),
    targetType: target?.type ?? null,
    targetId: target?.id ?? null,
    metadata,
  });
}
