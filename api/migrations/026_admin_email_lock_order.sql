-- Admin cancellation approval locks its account before locking the booking.
-- Check-in already owns the booking when it queues admin email. A recipient FK
-- would invert that order and deadlock these competing actions. Retain the ID
-- for history; dispatch still requires the active admin and saved preferences.
ALTER TABLE email_outbox DROP CONSTRAINT IF EXISTS email_outbox_notify_admin_user_id_fkey;
