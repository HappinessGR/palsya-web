import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { consultationStatusEnum } from './enums';
import { patientProfiles, users } from './users';

// A call a patient asks their assigned clinician for (src/lib/consultations.ts).
// One row per request; `status` moves through:
//   requested            the patient asked for `scheduled_at`
//   confirmed            the clinician accepted it, or the patient accepted a new time
//   reschedule_proposed  the clinician put a different time in `scheduled_at`; the patient decides
//   declined             the clinician said no
//   cancelled            the patient withdrew it
// "Completed" is not stored: it is a confirmed call whose time has passed.
// clinician_id is the clinician the call was booked with, kept even if the
// patient is later assigned to someone else.
export const consultations = pgTable(
  'consultations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    patientProfileId: uuid('patient_profile_id')
      .notNull()
      .references(() => patientProfiles.id, { onDelete: 'cascade' }),
    clinicianId: uuid('clinician_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: consultationStatusEnum('status').notNull().default('requested'),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
    // What the patient wants to talk about; never copied into the audit log.
    patientNote: text('patient_note'),
    // The clinician's message with a decline or a new time.
    clinicianNote: text('clinician_note'),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('consultations_patient_profile_id_scheduled_at_idx').on(table.patientProfileId, table.scheduledAt),
    index('consultations_clinician_id_scheduled_at_idx').on(table.clinicianId, table.scheduledAt),
  ],
);
