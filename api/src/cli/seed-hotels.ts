import { pool } from '../db.js';

// Draft records only. An admin must verify hotel contracts, room types, prices and allotments before activation.
const hotels = [
  ['verta-hotel-mahbas', 'فندق فيرتا المحبس', 'Verta Hotel Mahbas', 'Verta Hotel Mahbas', 'makkah'],
  ['rafahya-al-kiram', 'فندق رفاهية الكرام', 'Rafahya Al Kiram Hotel', 'Rafahya Al Kiram Otel', 'makkah'],
  ['miraj-tayba', 'فندق مِراج طيبة', 'Miraj Tayba Hotel', 'Miraj Tayba Otel', 'madinah'],
  ['diwan-al-hijrah', 'فندق ديوان الهجرة', 'Diwan Al Hijrah Hotel', 'Diwan Al Hijrah Otel', 'madinah'],
  ['arjwan-al-rose', 'فندق أرجوان روز', 'Arjwan Al Rose Hotel', 'Arjwan Al Rose Otel', 'madinah'],
  ['abraj-tabah', 'فندق أبراج طابة', 'Abraj Tabah Hotel', 'Abraj Tabah Otel', 'madinah'],
] as const;

try {
  for (const hotel of hotels) {
    await pool.query(`INSERT INTO hotels (slug,name_ar,name_en,name_tr,city,is_active)
      VALUES ($1,$2,$3,$4,$5,false) ON CONFLICT (slug) DO NOTHING`, [...hotel]);
  }
  process.stdout.write('Draft hotels seeded inactive. No rooms, prices or bookable inventory were created.\n');
} finally {
  await pool.end();
}
