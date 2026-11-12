-- Email-only hotel contacts are deliberately separate from privileged login accounts.
CREATE TABLE hotel_booking_email_settings (
  hotel_id uuid PRIMARY KEY REFERENCES hotels(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  reminder_enabled boolean NOT NULL DEFAULT true,
  reminder_hour integer NOT NULL DEFAULT 9 CHECK (reminder_hour BETWEEN 0 AND 23)
);
CREATE TABLE hotel_booking_email_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 150),
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254 AND email=lower(email)),
  language text NOT NULL CHECK (language IN ('ar','en','tr')),
  UNIQUE(hotel_id,email)
);
ALTER TABLE email_outbox ADD COLUMN notify_hotel_id uuid REFERENCES hotels(id) ON DELETE SET NULL;
ALTER TABLE email_outbox ADD COLUMN notify_recipient_id uuid REFERENCES hotel_booking_email_recipients(id) ON DELETE SET NULL;
ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_kind_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_kind_check CHECK (
  kind IN ('booking_confirmation','support_reply','booking_recovery','account_security','customer_access','booking_cancellation',
    'hotel_booking_confirmation','hotel_arrival_reminder','hotel_booking_cancelled'));
CREATE INDEX email_outbox_hotel_recipient_idx ON email_outbox(notify_recipient_id,booking_id) WHERE notify_recipient_id IS NOT NULL;
