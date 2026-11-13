CREATE TYPE "consultation_status" AS ENUM('requested', 'confirmed', 'reschedule_proposed', 'declined', 'cancelled');--> statement-breakpoint
CREATE TABLE "consultations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"patient_profile_id" uuid NOT NULL,
	"clinician_id" uuid NOT NULL,
	"status" "consultation_status" DEFAULT 'requested'::"consultation_status" NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"patient_note" text,
	"clinician_note" text,
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "consultations_patient_profile_id_scheduled_at_idx" ON "consultations" ("patient_profile_id","scheduled_at");--> statement-breakpoint
CREATE INDEX "consultations_clinician_id_scheduled_at_idx" ON "consultations" ("clinician_id","scheduled_at");--> statement-breakpoint
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_patient_profile_id_patient_profiles_id_fkey" FOREIGN KEY ("patient_profile_id") REFERENCES "patient_profiles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_clinician_id_users_id_fkey" FOREIGN KEY ("clinician_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
-- Audit codes for consultation booking (src/lib/consultations.ts).
INSERT INTO "action_types" ("code", "description") VALUES
	('consultation_requested', 'Patient asked their clinician for a consultation'),
	('consultation_updated', 'Consultation accepted, declined, rescheduled or cancelled')
ON CONFLICT ("code") DO NOTHING;
