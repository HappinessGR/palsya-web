CREATE TYPE "scan_source" AS ENUM('mobile', 'web');--> statement-breakpoint
CREATE TYPE "scan_status" AS ENUM('draft', 'complete');--> statement-breakpoint
CREATE TYPE "scan_step" AS ENUM('rest', 'brow', 'smile', 'eyes');--> statement-breakpoint
CREATE TABLE "scan_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"scan_id" uuid NOT NULL,
	"step" "scan_step" NOT NULL,
	"storage_key" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scan_photos_scan_id_step_key" UNIQUE("scan_id","step")
);
--> statement-breakpoint
CREATE TABLE "scans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"patient_profile_id" uuid NOT NULL,
	"status" "scan_status" DEFAULT 'draft'::"scan_status" NOT NULL,
	"source" "scan_source" DEFAULT 'mobile'::"scan_source" NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "scans_patient_profile_id_taken_at_idx" ON "scans" ("patient_profile_id","taken_at");--> statement-breakpoint
ALTER TABLE "scan_photos" ADD CONSTRAINT "scan_photos_scan_id_scans_id_fkey" FOREIGN KEY ("scan_id") REFERENCES "scans"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_patient_profile_id_patient_profiles_id_fkey" FOREIGN KEY ("patient_profile_id") REFERENCES "patient_profiles"("id") ON DELETE CASCADE;--> statement-breakpoint
-- Audit codes for scan photos (src/lib/scans.ts).
INSERT INTO "action_types" ("code", "description") VALUES
	('scan_completed', 'Patient finished uploading a face scan'),
	('scan_deleted', 'Patient deleted one of their face scans'),
	('scan_photo_viewed', 'Clinician or admin opened a patient scan photo')
ON CONFLICT ("code") DO NOTHING;
