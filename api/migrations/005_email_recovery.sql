ALTER TABLE public_rate_limits DROP CONSTRAINT public_rate_limits_scope_check;
ALTER TABLE public_rate_limits ADD CONSTRAINT public_rate_limits_scope_check CHECK (
  scope IN ('booking_hold','checkout_session','support_message','admin_login',
    'recovery_request','recovery_subject','recovery_verify','credential_reauth'));

CREATE TABLE email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deduplication_key text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('booking_confirmation','support_reply','booking_recovery','account_security')),
  recipient text NOT NULL,
  encrypted_payload text,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','sending','sent','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  locked_at timestamptz,
  lease_token uuid,
  last_error_code text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_outbox_delivery_idx ON email_outbox(state,available_at);
CREATE INDEX email_outbox_expiry_idx ON email_outbox(expires_at) WHERE encrypted_payload IS NOT NULL;

CREATE TABLE booking_access_recoveries (
  id uuid PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_recovery_booking_idx ON booking_access_recoveries(booking_id);
CREATE INDEX booking_recovery_expiry_idx ON booking_access_recoveries(expires_at);
