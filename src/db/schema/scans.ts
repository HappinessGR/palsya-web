import { index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { scanSourceEnum, scanStatusEnum, scanStepEnum } from './enums';
import { patientProfiles } from './users';

// A guided face scan: one photo per expression (src/lib/scans.ts).
//   draft     the patient is still uploading photos; only they can see it
//   complete  all four photos are in; it can no longer be changed, only deleted
// The image files live in private object storage (src/lib/storage.ts); only
// their keys are stored here.
export const scans = pgTable(
  'scans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    patientProfileId: uuid('patient_profile_id')
      .notNull()
      .references(() => patientProfiles.id, { onDelete: 'cascade' }),
    status: scanStatusEnum('status').notNull().default('draft'),
    source: scanSourceEnum('source').notNull().default('mobile'),
    // When the photos were taken, as reported by the device (defaults to the upload time).
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('scans_patient_profile_id_taken_at_idx').on(table.patientProfileId, table.takenAt)],
);

export const scanPhotos = pgTable(
  'scan_photos',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    scanId: uuid('scan_id')
      .notNull()
      .references(() => scans.id, { onDelete: 'cascade' }),
    step: scanStepEnum('step').notNull(),
    storageKey: text('storage_key').notNull(),
    contentType: text('content_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique('scan_photos_scan_id_step_key').on(table.scanId, table.step)],
);
