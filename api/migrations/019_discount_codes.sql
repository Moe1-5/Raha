CREATE TABLE discount_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK(code ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'),
  kind text NOT NULL CHECK(kind IN ('percentage','fixed')),
  value integer NOT NULL CHECK(value>0),
  max_discount_halalas integer CHECK(max_discount_halalas>0),
  minimum_halalas integer NOT NULL DEFAULT 0 CHECK(minimum_halalas>=0),
  hotel_id uuid REFERENCES hotels(id) ON DELETE RESTRICT,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
  max_uses integer NOT NULL CHECK(max_uses BETWEEN 1 AND 1000000),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(kind<>'percentage' OR value<=90)
);
ALTER TABLE booking_holds ADD COLUMN discount_code_id uuid REFERENCES discount_codes(id) ON DELETE RESTRICT;
ALTER TABLE booking_holds ADD COLUMN discount_code text;
ALTER TABLE booking_holds ADD COLUMN subtotal_halalas integer;
ALTER TABLE booking_holds ADD COLUMN discount_halalas integer NOT NULL DEFAULT 0 CHECK(discount_halalas>=0);
UPDATE booking_holds SET subtotal_halalas=total_halalas;
ALTER TABLE booking_holds ADD CONSTRAINT hold_discount_amounts CHECK(subtotal_halalas IS NULL OR subtotal_halalas=total_halalas+discount_halalas);
CREATE INDEX hold_discount_usage_idx ON booking_holds(discount_code_id,status,expires_at);
-- Historical snapshots do not change when a code is disabled or expires.
ALTER TABLE bookings ADD COLUMN subtotal_halalas integer;
ALTER TABLE bookings ADD COLUMN discount_halalas integer NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN discount_code text;
UPDATE bookings SET subtotal_halalas=total_halalas;
CREATE FUNCTION snapshot_booking_discount() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT h.subtotal_halalas,h.discount_halalas,h.discount_code
    INTO NEW.subtotal_halalas,NEW.discount_halalas,NEW.discount_code
    FROM booking_holds h WHERE h.id=NEW.hold_id;
  NEW.subtotal_halalas=COALESCE(NEW.subtotal_halalas,NEW.total_halalas);
  NEW.discount_halalas=COALESCE(NEW.discount_halalas,0);
  IF NEW.subtotal_halalas<>NEW.total_halalas+NEW.discount_halalas THEN
    RAISE EXCEPTION 'Booking discount snapshot differs from its hold';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER booking_discount_snapshot BEFORE INSERT ON bookings FOR EACH ROW EXECUTE FUNCTION snapshot_booking_discount();
