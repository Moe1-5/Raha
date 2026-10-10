CREATE TABLE cities (
  slug text PRIMARY KEY CHECK(length(slug) BETWEEN 1 AND 80 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_ar text NOT NULL CHECK(length(name_ar) BETWEEN 2 AND 150),
  name_en text NOT NULL CHECK(length(name_en) BETWEEN 2 AND 150),
  name_tr text NOT NULL CHECK(length(name_tr) BETWEEN 2 AND 150),
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO cities(slug,name_ar,name_en,name_tr) VALUES
  ('makkah','مكة المكرمة','Makkah','Mekke'),('madinah','المدينة المنورة','Madinah','Medine');
ALTER TABLE hotels DROP CONSTRAINT hotels_city_check;
ALTER TABLE hotels ADD CONSTRAINT hotels_city_fkey FOREIGN KEY(city) REFERENCES cities(slug) ON DELETE RESTRICT;
