ALTER TABLE hotels ADD COLUMN is_published boolean NOT NULL DEFAULT false;
ALTER TABLE hotels ADD COLUMN content jsonb CHECK (content IS NULL OR jsonb_typeof(content)='object');

-- These properties already appear in the public marketing catalogue. Create
-- presentation records only: never invent room types, rates or bookable stock.
INSERT INTO hotels(slug,name_ar,name_en,name_tr,city,is_published) VALUES
 ('verta-hotel-mahbas','فندق فيرتا المحبس','Verta Hotel Mahbas','Verta Hotel Mahbas','makkah',true),
 ('rafahya-al-kiram','فندق رفاهية الكرام','Rafahya Al Kiram Hotel','Rafahya Al Kiram Otel','makkah',true),
 ('miraj-tayba','فندق مِراج طيبة','Miraj Tayba Hotel','Miraj Tayba Otel','madinah',true),
 ('diwan-al-hijrah','فندق ديوان الهجرة','Diwan Al Hijrah Hotel','Diwan Al Hijrah Otel','madinah',true),
 ('arjwan-al-rose','فندق أرجوان روز','Arjwan Al Rose Hotel','Arjwan Al Rose Otel','madinah',true),
 ('abraj-tabah','فندق أبراج طابة','Abraj Tabah Hotel','Abraj Tabah Otel','madinah',true)
ON CONFLICT (slug) DO NOTHING;
UPDATE hotels SET is_published=true WHERE is_active=true OR slug IN
 ('verta-hotel-mahbas','rafahya-al-kiram','miraj-tayba','diwan-al-hijrah','arjwan-al-rose','abraj-tabah');
