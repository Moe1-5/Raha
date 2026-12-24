ALTER TABLE hotel_images
  ADD COLUMN storage_provider text NOT NULL DEFAULT 'filesystem',
  ADD COLUMN object_key text,
  ADD CONSTRAINT hotel_images_storage_provider_check CHECK (storage_provider IN ('filesystem','r2')),
  ADD CONSTRAINT hotel_images_storage_location_check CHECK (
    (storage_provider='filesystem' AND object_key IS NULL)
    OR (storage_provider='r2' AND object_key IS NOT NULL AND length(object_key) BETWEEN 1 AND 512)
  );
CREATE UNIQUE INDEX hotel_images_r2_key_idx ON hotel_images(object_key) WHERE storage_provider='r2';
