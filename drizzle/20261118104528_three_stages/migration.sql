-- The programme now has three stages (Refine and Maintain, stages 4 and 5, were removed).
-- Move every stored stage 4/5 to stage 3 first, then limit the columns to 1-3.
UPDATE "patient_profiles" SET "phase" = 3 WHERE "phase" > 3;--> statement-breakpoint
UPDATE "phase_assignments" SET "stage" = 3 WHERE "stage" > 3;--> statement-breakpoint
-- Content tagged for stage 4/5 is tagged for stage 3 instead, so no item loses all its stages.
INSERT INTO "exercise_stages" ("exercise_id", "stage") SELECT DISTINCT "exercise_id", 3 FROM "exercise_stages" WHERE "stage" > 3 ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM "exercise_stages" WHERE "stage" > 3;--> statement-breakpoint
INSERT INTO "routine_item_stages" ("routine_item_id", "stage") SELECT DISTINCT "routine_item_id", 3 FROM "routine_item_stages" WHERE "stage" > 3 ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM "routine_item_stages" WHERE "stage" > 3;--> statement-breakpoint
INSERT INTO "taping_technique_stages" ("taping_technique_id", "stage") SELECT DISTINCT "taping_technique_id", 3 FROM "taping_technique_stages" WHERE "stage" > 3 ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM "taping_technique_stages" WHERE "stage" > 3;--> statement-breakpoint
ALTER TABLE "patient_profiles" DROP CONSTRAINT "patient_profiles_phase_check", ADD CONSTRAINT "patient_profiles_phase_check" CHECK ("phase" BETWEEN 1 AND 3);--> statement-breakpoint
ALTER TABLE "phase_assignments" DROP CONSTRAINT "phase_assignments_stage_check", ADD CONSTRAINT "phase_assignments_stage_check" CHECK ("stage" BETWEEN 1 AND 3);--> statement-breakpoint
ALTER TABLE "exercise_stages" DROP CONSTRAINT "exercise_stages_stage_check", ADD CONSTRAINT "exercise_stages_stage_check" CHECK ("stage" BETWEEN 1 AND 3);--> statement-breakpoint
ALTER TABLE "routine_item_stages" DROP CONSTRAINT "routine_item_stages_stage_check", ADD CONSTRAINT "routine_item_stages_stage_check" CHECK ("stage" BETWEEN 1 AND 3);--> statement-breakpoint
ALTER TABLE "taping_technique_stages" DROP CONSTRAINT "taping_technique_stages_stage_check", ADD CONSTRAINT "taping_technique_stages_stage_check" CHECK ("stage" BETWEEN 1 AND 3);
