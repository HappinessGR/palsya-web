import { index, pgEnum, pgTable, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { users } from './users';

// Why two accounts look like the same person (src/lib/duplicates.ts).
export const duplicateReasonEnum = pgEnum('duplicate_reason', ['email', 'card']);

/**
 * "These two accounts may be the same person" (e.g. a second free trial with
 * a new email address). Only shown to admins in /admin/users; nothing is
 * blocked automatically. One row per (account, other account, reason); an
 * admin marks it resolved ("not a duplicate").
 */
export const accountDuplicateFlags = pgTable(
  'account_duplicate_flags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    otherUserId: uuid('other_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: duplicateReasonEnum('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => [
    unique('account_duplicate_flags_pair_reason_uq').on(table.userId, table.otherUserId, table.reason),
    index('account_duplicate_flags_other_user_id_idx').on(table.otherUserId),
    index('account_duplicate_flags_resolved_by_idx').on(table.resolvedBy),
  ],
);

export type AccountDuplicateFlag = typeof accountDuplicateFlags.$inferSelect;
