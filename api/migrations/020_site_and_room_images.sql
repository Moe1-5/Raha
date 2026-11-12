ALTER TABLE hotel_images ALTER COLUMN hotel_id DROP NOT NULL;
CREATE UNIQUE INDEX site_image_sha_idx ON hotel_images(sha256) WHERE hotel_id IS NULL;
CREATE TABLE site_media (
  slot text NOT NULL,
  language text NOT NULL CHECK(language IN ('ar','en','tr')),
  photos jsonb NOT NULL CHECK(jsonb_typeof(photos)='array'),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(slot,language)
);
ALTER TABLE room_types ADD COLUMN photos jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(photos)='array');
