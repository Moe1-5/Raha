CREATE TABLE hotel_images (
  id uuid PRIMARY KEY,
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE RESTRICT,
  uploaded_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
  byte_size integer NOT NULL CHECK(byte_size BETWEEN 1 AND 5242880),
  width integer NOT NULL CHECK(width BETWEEN 1 AND 2400),
  height integer NOT NULL CHECK(height BETWEEN 1 AND 2400),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(hotel_id,sha256)
);
CREATE INDEX hotel_images_hotel_idx ON hotel_images(hotel_id,created_at);
ALTER TABLE public_rate_limits DROP CONSTRAINT public_rate_limits_scope_check;
ALTER TABLE public_rate_limits ADD CONSTRAINT public_rate_limits_scope_check CHECK (
  scope IN ('booking_hold','checkout_session','support_message','admin_login',
    'recovery_request','recovery_subject','recovery_verify','credential_reauth',
    'customer_access_request','customer_access_subject','customer_access_verify','payment_verify','cancellation_request','hotel_image_upload'));
