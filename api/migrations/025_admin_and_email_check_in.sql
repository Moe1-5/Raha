CREATE TABLE admin_booking_email_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  booking_confirmed boolean NOT NULL DEFAULT false,
  guest_checked_in boolean NOT NULL DEFAULT false,
  language text NOT NULL DEFAULT 'ar' CHECK (language IN ('ar','en','tr'))
);
ALTER TABLE email_outbox ADD COLUMN notify_admin_user_id uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_kind_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_kind_check CHECK (
  kind IN ('booking_confirmation','support_reply','booking_recovery','account_security','customer_access','booking_cancellation',
    'hotel_booking_confirmation','hotel_arrival_reminder','hotel_booking_cancelled','hotel_check_in',
    'admin_booking_confirmed','admin_guest_checked_in'));

ALTER TABLE hotel_booking_email_settings ADD COLUMN check_in_links_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE hotel_check_in_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES hotel_booking_email_recipients(id) ON DELETE CASCADE,
  recipient_email text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  not_before timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > not_before),
  consumed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(booking_id,recipient_id)
);
ALTER TABLE public_rate_limits DROP CONSTRAINT public_rate_limits_scope_check;
ALTER TABLE public_rate_limits ADD CONSTRAINT public_rate_limits_scope_check CHECK (
  scope IN ('booking_hold','checkout_session','support_message','admin_login','recovery_request','recovery_subject',
    'recovery_verify','credential_reauth','customer_access_request','customer_access_subject','customer_access_verify',
    'payment_verify','cancellation_request','hotel_image_upload','hotel_check_in'));
