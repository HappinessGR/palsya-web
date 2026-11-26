/**
 * The photo steps of a guided face scan. One source for the database enum
 * (src/db/schema/enums.ts), the scan API (src/lib/scans.ts) and the website
 * capture page (app/dashboard/scan/scanner.ts). Safe to import in client code.
 *
 * Adding a step needs a migration (the `scan_step` enum), step text in
 * locales/<locale>/appScan.json and an update to docs/scan-api.md.
 */

/** Capture order, which is also the order photos are shown and returned in. */
export const SCAN_STEPS = [
  "rest", // neutral, eyes open
  "brow", // raise the eyebrows
  "eyes", // close the eyes without effort
  "eyes_down", // look down, then close the eyes
  "smile", // smile with the mouth closed
  "smile_open", // open smile
  "pucker", // pucker the lips / whistle
  "lower_lip", // pull the mouth corners down / show the lower teeth
  "nose", // wrinkle the nose
] as const;

export type ScanStep = (typeof SCAN_STEPS)[number];

/**
 * The `scan_step` enum values in the order they were added to Postgres. Only
 * ever append here: changing the order makes drizzle-kit drop and recreate the
 * type instead of adding a value.
 */
export const SCAN_STEP_DB_VALUES = ["rest", "brow", "smile", "eyes", "eyes_down", "smile_open", "pucker", "lower_lip", "nose"] as const;

// Both lists must hold the same steps (checked at compile time).
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const sameSteps: Same<ScanStep, (typeof SCAN_STEP_DB_VALUES)[number]> = true;
void sameSteps;
