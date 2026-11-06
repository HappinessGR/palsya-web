-- Audit code for an admin emailing a user a password reset link (src/lib/password-reset.ts adminSendPasswordReset).
INSERT INTO "action_types" ("code", "description") VALUES
	('password_reset_sent', 'Sent a user a password reset link')
ON CONFLICT ("code") DO NOTHING;
