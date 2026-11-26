CREATE TYPE "duplicate_reason" AS ENUM('email', 'card');--> statement-breakpoint
CREATE TABLE "account_duplicate_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"other_user_id" uuid NOT NULL,
	"reason" "duplicate_reason" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	CONSTRAINT "account_duplicate_flags_pair_reason_uq" UNIQUE("user_id","other_user_id","reason")
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "current_period_start" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "card_fingerprint" text;--> statement-breakpoint
CREATE INDEX "account_duplicate_flags_other_user_id_idx" ON "account_duplicate_flags" ("other_user_id");--> statement-breakpoint
CREATE INDEX "account_duplicate_flags_resolved_by_idx" ON "account_duplicate_flags" ("resolved_by");--> statement-breakpoint
ALTER TABLE "account_duplicate_flags" ADD CONSTRAINT "account_duplicate_flags_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "account_duplicate_flags" ADD CONSTRAINT "account_duplicate_flags_other_user_id_users_id_fkey" FOREIGN KEY ("other_user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "account_duplicate_flags" ADD CONSTRAINT "account_duplicate_flags_resolved_by_users_id_fkey" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
-- Audit codes for ending a trial early (app/api/billing/start-now) and resolving duplicate-account flags (src/lib/duplicates.ts).
INSERT INTO "action_types" ("code", "description") VALUES
	('billing_trial_ended_early', 'Patient ended the free trial early and started the paid plan'),
	('duplicate_flag_resolved', 'Admin marked a possible duplicate account as not a duplicate')
ON CONFLICT ("code") DO NOTHING;
