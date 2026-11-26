CREATE TABLE "stripe_events" (
	"id" text PRIMARY KEY,
	"type" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "cancel_at_period_end" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "card_brand" text;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "card_last4" text;--> statement-breakpoint
-- Audit codes for billing self-service (lib/billing/trial-subscription.service.ts).
INSERT INTO "action_types" ("code", "description") VALUES
	('billing_card_added', 'Patient added or replaced the card for their subscription'),
	('billing_portal_opened', 'Patient opened the Stripe billing portal')
ON CONFLICT ("code") DO NOTHING;
