CREATE TABLE checkout_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hold_id uuid NOT NULL UNIQUE REFERENCES booking_holds(id) ON DELETE RESTRICT,
  guest_name text NOT NULL,
  guest_email text NOT NULL,
  guest_phone text NOT NULL,
  client_token_hash text NOT NULL UNIQUE,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','manual_review')),
  booking_id uuid UNIQUE REFERENCES bookings(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX checkout_sessions_status_idx ON checkout_sessions(status,created_at DESC);

ALTER TABLE payment_attempts ADD COLUMN checkout_id uuid REFERENCES checkout_sessions(id) ON DELETE RESTRICT;
ALTER TABLE bookings ADD COLUMN access_token_expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days');

CREATE TABLE payment_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  checkout_id uuid NOT NULL REFERENCES checkout_sessions(id) ON DELETE RESTRICT,
  payment_attempt_id uuid NOT NULL UNIQUE REFERENCES payment_attempts(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (reason IN ('expired_hold','duplicate_payment','amount_mismatch','currency_mismatch')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  resolution_note text,
  resolved_by uuid REFERENCES users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX payment_exceptions_open_idx ON payment_exceptions(created_at DESC) WHERE status='open';

CREATE TABLE hotel_settlement_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE RESTRICT,
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE RESTRICT,
  gross_halalas integer NOT NULL CHECK (gross_halalas >= 0),
  hotel_share_halalas integer CHECK (hotel_share_halalas >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','recorded','settled')),
  admin_note text,
  settled_at timestamptz,
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX hotel_settlement_entries_status_idx ON hotel_settlement_entries(status,created_at DESC);
