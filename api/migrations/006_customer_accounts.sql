CREATE TABLE customer_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX customer_accounts_email_idx ON customer_accounts(lower(email));

CREATE TABLE customer_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_sessions_customer_idx ON customer_sessions(customer_id);
CREATE INDEX customer_sessions_expiry_idx ON customer_sessions(expires_at);

CREATE TABLE customer_access_challenges (
  id uuid PRIMARY KEY,
  email text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_challenges_email_idx ON customer_access_challenges(email);
CREATE INDEX customer_challenges_expiry_idx ON customer_access_challenges(expires_at);

ALTER TABLE bookings ADD COLUMN customer_id uuid REFERENCES customer_accounts(id) ON DELETE RESTRICT;
ALTER TABLE checkout_sessions ADD COLUMN customer_id uuid REFERENCES customer_accounts(id) ON DELETE RESTRICT;
CREATE INDEX bookings_customer_idx ON bookings(customer_id,created_at DESC,id DESC) WHERE customer_id IS NOT NULL;

ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_kind_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_kind_check CHECK (
  kind IN ('booking_confirmation','support_reply','booking_recovery','account_security','customer_access'));
ALTER TABLE public_rate_limits DROP CONSTRAINT public_rate_limits_scope_check;
ALTER TABLE public_rate_limits ADD CONSTRAINT public_rate_limits_scope_check CHECK (
  scope IN ('booking_hold','checkout_session','support_message','admin_login',
    'recovery_request','recovery_subject','recovery_verify','credential_reauth',
    'customer_access_request','customer_access_subject','customer_access_verify'));

CREATE INDEX bookings_dates_idx ON bookings(check_in,created_at,id);
CREATE INDEX support_threads_status_created_idx ON support_threads(status,created_at DESC,id DESC);
CREATE INDEX email_outbox_created_idx ON email_outbox(created_at DESC,id DESC);
