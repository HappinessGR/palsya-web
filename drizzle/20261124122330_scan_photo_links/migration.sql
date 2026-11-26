-- Scan photos are now viewed through short-lived signed storage URLs instead of
-- through our server, so a clinician or admin is logged when the links are
-- handed out (src/lib/scans.ts). scan_photo_viewed stays for existing rows.
INSERT INTO "action_types" ("code", "description") VALUES
	('scan_photo_links_issued', 'Clinician or admin was given view links to a patient''s scan photos')
ON CONFLICT ("code") DO NOTHING;
