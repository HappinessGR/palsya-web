/**
 * The single definition of what each role may do. Pages, server actions and
 * API routes ask `can(role, permission)` (via src/lib/authz.ts) instead of
 * comparing role strings themselves, so changing what a role can do means
 * editing this file only.
 *
 * The role itself comes from users.role in the database — written only by
 * server code (public sign-up → patient, accepted invitation → the invited
 * role, an admin's role change, scripts/create_admin.mjs). Nothing the browser
 * sends (form fields, query strings, storage) is ever read as a role.
 */
export type AppRole = "patient" | "clinician" | "admin";

export const APP_ROLES: readonly AppRole[] = ["patient", "clinician", "admin"];

export type Permission =
  // Patient: only their own record.
  | "self:programme" // own dashboard, sessions, progress, onboarding, booking a call with their clinician
  | "self:billing" // own trial / subscription / payment method
  // Clinician: only patients assigned to them (checked per record by assertCanAccessPatient).
  | "patients:assigned:read"
  | "patients:assigned:notes"
  | "patients:assigned:stage"
  | "patients:assigned:consultations" // answer calls their patients ask for (src/lib/consultations.ts)
  | "patients:assigned:photos" // view the scan photos of their patients (src/lib/scans.ts)
  // Admin.
  | "patients:all:read"
  | "patients:all:photos" // view any patient's scan photos
  | "users:read"
  | "users:invite"
  | "users:role"
  | "users:status"
  | "users:password_reset" // email a user a reset link (never see or set the password)
  | "users:duplicates" // see and resolve "possible duplicate account" flags (src/lib/duplicates.ts)
  | "assignments:write"
  | "audit:read"
  | "settings:write"
  | "content:write"; // edit and publish the website text (src/lib/site-text.ts)

export const ROLE_PERMISSIONS: Record<AppRole, readonly Permission[]> = {
  patient: ["self:programme", "self:billing"],
  clinician: [
    "patients:assigned:read",
    "patients:assigned:notes",
    "patients:assigned:stage",
    "patients:assigned:consultations",
    "patients:assigned:photos",
  ],
  admin: [
    "patients:all:read",
    "patients:all:photos",
    "users:read",
    "users:invite",
    "users:role",
    "users:status",
    "users:password_reset",
    "users:duplicates",
    "assignments:write",
    "audit:read",
    "settings:write",
    "content:write",
  ],
};

/** Where each role lands after signing in, and where a wrong-area visit is sent. */
export const ROLE_HOME: Record<AppRole, string> = {
  patient: "/patient",
  clinician: "/clinician",
  admin: "/admin",
};

/** Roles an admin may hand out through an invitation. Patients sign up themselves. */
export const INVITABLE_ROLES: readonly AppRole[] = ["clinician", "admin"];

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === "string" && (APP_ROLES as readonly string[]).includes(value);
}

/** Maps the DB enum (which also has the legacy "superuser") onto app roles. */
export function toAppRole(dbRole: string | null | undefined): AppRole | null {
  if (dbRole === "superuser") return "admin";
  return isAppRole(dbRole) ? dbRole : null;
}

export function can(role: AppRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
