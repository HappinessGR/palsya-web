import { boolean, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Keyed on Clerk's user id directly, not a FK to users.id: there is no
// Clerk-to-DB sync webhook yet (see users.ts / dashboard/data.ts), so a
// matching `users` row is not guaranteed to exist when a patient starts a
// trial. Revisit as a FK once that sync exists.
export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),

  clerkUserId: text('clerk_user_id').notNull().unique(),

  stripeCustomerId: text('stripe_customer_id').notNull().unique(),
  stripeSubscriptionId: text('stripe_subscription_id').notNull().unique(),
  priceId: text('price_id').notNull(),

  // 'trialing' | 'active' | 'past_due' | 'canceled' | 'unpaid' | 'incomplete_expired'
  status: text('status').notNull(),

  trialEnd: timestamp('trial_end', { withTimezone: true }),
  // Start of the current billing period: included consultations are counted from here (lib/billing/entitlements.ts).
  currentPeriodStart: timestamp('current_period_start', { withTimezone: true }),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  // Set when the patient cancels in the Stripe Customer Portal: access runs to currentPeriodEnd.
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),

  // The default card, for display only ("Visa ···· 4242"). Null = no card on file.
  cardBrand: text('card_brand'),
  cardLast4: text('card_last4'),
  // Stripe's card fingerprint: the same for the same card on any customer. Only
  // used to flag possible duplicate accounts for an admin (src/lib/duplicates.ts).
  cardFingerprint: text('card_fingerprint'),

  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Stripe webhook event ids already handled, so a redelivered event is not
 * processed twice (Stripe retries until it gets a 2xx).
 */
export const stripeEvents = pgTable('stripe_events', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Subscription = typeof subscriptions.$inferSelect;
export type NewSubscription = typeof subscriptions.$inferInsert;
