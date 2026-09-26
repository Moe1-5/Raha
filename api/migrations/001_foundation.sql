CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE hotels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  name_tr text NOT NULL,
  city text NOT NULL CHECK (city IN ('makkah', 'madinah')),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE room_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE RESTRICT,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  name_tr text NOT NULL,
  max_guests integer NOT NULL CHECK (max_guests > 0),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX room_types_hotel_idx ON room_types(hotel_id);

CREATE TABLE inventory_days (
  room_type_id uuid NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  stay_date date NOT NULL,
  allotment integer NOT NULL CHECK (allotment >= 0),
  staff_blocked integer NOT NULL DEFAULT 0 CHECK (staff_blocked >= 0),
  price_halalas integer NOT NULL CHECK (price_halalas >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_type_id, stay_date),
  CHECK (staff_blocked <= allotment)
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'hotel_staff')),
  totp_secret text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));

CREATE TABLE user_hotel_assignments (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, hotel_id)
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sessions_user_idx ON sessions(user_id);

CREATE TABLE booking_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id uuid NOT NULL REFERENCES room_types(id) ON DELETE RESTRICT,
  check_in date NOT NULL,
  check_out date NOT NULL,
  room_count integer NOT NULL CHECK (room_count > 0),
  guest_count integer NOT NULL CHECK (guest_count > 0),
  total_halalas integer NOT NULL CHECK (total_halalas >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'converted', 'expired')),
  expires_at timestamptz NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out > check_in)
);

CREATE INDEX booking_holds_availability_idx ON booking_holds(room_type_id, check_in, check_out, expires_at) WHERE status = 'active';

CREATE TABLE hold_nights (
  hold_id uuid NOT NULL REFERENCES booking_holds(id) ON DELETE CASCADE,
  stay_date date NOT NULL,
  price_halalas integer NOT NULL CHECK (price_halalas >= 0),
  PRIMARY KEY (hold_id, stay_date)
);

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hold_id uuid NOT NULL UNIQUE REFERENCES booking_holds(id) ON DELETE RESTRICT,
  room_type_id uuid NOT NULL REFERENCES room_types(id) ON DELETE RESTRICT,
  guest_name text NOT NULL,
  guest_email text NOT NULL,
  guest_phone text NOT NULL,
  check_in date NOT NULL,
  check_out date NOT NULL,
  room_count integer NOT NULL CHECK (room_count > 0),
  guest_count integer NOT NULL CHECK (guest_count > 0),
  total_halalas integer NOT NULL CHECK (total_halalas >= 0),
  status text NOT NULL CHECK (status IN ('confirmed', 'checked_in', 'checked_out', 'no_show')),
  access_token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out > check_in)
);

CREATE INDEX bookings_room_date_idx ON bookings(room_type_id, check_in, check_out);

CREATE TABLE booking_nights (
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  stay_date date NOT NULL,
  price_halalas integer NOT NULL CHECK (price_halalas >= 0),
  PRIMARY KEY (booking_id, stay_date)
);

CREATE TABLE payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hold_id uuid NOT NULL REFERENCES booking_holds(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('mock', 'moyasar')),
  provider_reference text,
  amount_halalas integer NOT NULL CHECK (amount_halalas >= 0),
  status text NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX payment_provider_reference_idx ON payment_attempts(provider, provider_reference) WHERE provider_reference IS NOT NULL;

CREATE TABLE support_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES support_threads(id) ON DELETE CASCADE,
  sender_kind text NOT NULL CHECK (sender_kind IN ('customer', 'admin')),
  sender_user_id uuid REFERENCES users(id),
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_events (
  id bigserial PRIMARY KEY,
  actor_user_id uuid REFERENCES users(id),
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_events_created_idx ON audit_events(created_at DESC);
