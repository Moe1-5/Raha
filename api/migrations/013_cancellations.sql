-- Cancellation releases inventory, not money. Retain historical nights/payments.
ALTER TABLE bookings DROP CONSTRAINT bookings_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_status_check CHECK (
  status IN ('confirmed','checked_in','checked_out','no_show','cancelled'));
ALTER TABLE bookings ADD COLUMN cancelled_at timestamptz;

CREATE TABLE cancellation_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  idempotency_key uuid NOT NULL UNIQUE,
  reason text NOT NULL CHECK (length(reason) BETWEEN 5 AND 2000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined','withdrawn')),
  decision_note text CHECK (length(decision_note) BETWEEN 5 AND 2000),
  reviewed_by uuid REFERENCES users(id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status='pending' AND decided_at IS NULL AND decision_note IS NULL AND reviewed_by IS NULL)
    OR (status='withdrawn' AND decided_at IS NOT NULL AND reviewed_by IS NULL)
    OR (status IN ('approved','declined') AND decided_at IS NOT NULL AND reviewed_by IS NOT NULL AND decision_note IS NOT NULL))
);
CREATE UNIQUE INDEX cancellation_one_pending_idx ON cancellation_requests(booking_id) WHERE status='pending';
CREATE INDEX cancellation_list_idx ON cancellation_requests(status,created_at DESC,id DESC);
CREATE INDEX cancellation_booking_idx ON cancellation_requests(booking_id,created_at DESC);

ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_kind_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_kind_check CHECK (
  kind IN ('booking_confirmation','support_reply','booking_recovery','account_security','customer_access','booking_cancellation'));
ALTER TABLE public_rate_limits DROP CONSTRAINT public_rate_limits_scope_check;
ALTER TABLE public_rate_limits ADD CONSTRAINT public_rate_limits_scope_check CHECK (
  scope IN ('booking_hold','checkout_session','support_message','admin_login',
    'recovery_request','recovery_subject','recovery_verify','credential_reauth',
    'customer_access_request','customer_access_subject','customer_access_verify','payment_verify','cancellation_request'));
