import { pool, transaction } from '../db.js';
import { databaseUrl, isProduction } from '../config.js';
import { todayInSaudi } from '../dates.js';
import { hashPassword, newTotpSecret } from '../security.js';

const database = new URL(databaseUrl()).pathname.slice(1);
if (isProduction || database !== 'raha_review' || process.env.DEV_BROWSER_MOCK !== 'true') {
  throw new Error('Review seed is allowed only in the local raha_review database with DEV_BROWSER_MOCK=true');
}
const adminPassword = process.env.REVIEW_ADMIN_PASSWORD;
const staffPassword = process.env.REVIEW_STAFF_PASSWORD;
if (!adminPassword || adminPassword.length < 16 || !staffPassword || staffPassword.length < 16) {
  throw new Error('Set REVIEW_ADMIN_PASSWORD and REVIEW_STAFF_PASSWORD (16+ characters) for local review');
}

try {
  const adminSecret = newTotpSecret();
  const staffSecret = newTotpSecret();
  const adminHash = await hashPassword(adminPassword);
  const staffHash = await hashPassword(staffPassword);
  await transaction(async client => {
    const hotel = await client.query<{ id: string }>(`INSERT INTO hotels (slug,name_ar,name_en,name_tr,city,is_active,is_published)
      VALUES ('local-demo-hotel','فندق تجريبي — ليس حقيقيًا','LOCAL DEMO HOTEL — NOT REAL','YEREL DEMO OTEL — GERÇEK DEĞİL','makkah',true,true)
      ON CONFLICT (slug) DO UPDATE SET is_active=true,is_published=true RETURNING id`);
    const hotelId = hotel.rows[0]!.id;
    const room = await client.query<{ id: string }>(`SELECT id FROM room_types WHERE hotel_id=$1 AND name_en='Demo double room' LIMIT 1`, [hotelId]);
    let roomId = room.rows[0]?.id;
    if (!roomId) {
      const created = await client.query<{ id: string }>(`INSERT INTO room_types (hotel_id,name_ar,name_en,name_tr,max_guests,is_active)
        VALUES ($1,'غرفة مزدوجة تجريبية','Demo double room','Demo çift kişilik oda',2,true) RETURNING id`, [hotelId]);
      roomId = created.rows[0]!.id;
    }
    const start = Date.parse(`${todayInSaudi()}T00:00:00Z`);
    for (let i = 1; i <= 45; i++) {
      const day = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      await client.query(`INSERT INTO inventory_days (room_type_id,stay_date,allotment,price_halalas)
        VALUES ($1,$2,4,28000) ON CONFLICT (room_type_id,stay_date) DO NOTHING`, [roomId, day]);
    }
    const admin = await client.query<{ id: string }>(`INSERT INTO users (email,password_hash,role,totp_secret)
      VALUES ('review-admin@example.invalid',$1,'admin',$2) ON CONFLICT DO NOTHING RETURNING id`, [adminHash, adminSecret]);
    const staff = await client.query<{ id: string }>(`INSERT INTO users (email,password_hash,role,totp_secret)
      VALUES ('review-staff@example.invalid',$1,'hotel_staff',$2) ON CONFLICT DO NOTHING RETURNING id`, [staffHash, staffSecret]);
    if (!admin.rows[0] || !staff.rows[0]) throw new Error('Review users already exist. Use a new disposable review database.');
    await client.query('INSERT INTO user_hotel_assignments (user_id,hotel_id) VALUES ($1,$2)', [staff.rows[0]!.id, hotelId]);
  });
  process.stdout.write(`Review-only admin: review-admin@example.invalid\nAuthenticator secret: ${adminSecret}\n`);
  process.stdout.write(`Review-only staff: review-staff@example.invalid\nAuthenticator secret: ${staffSecret}\n`);
  process.stdout.write('The only active bookable hotel is clearly labeled LOCAL DEMO HOTEL — NOT REAL. No real cards or payments are used.\n');
} finally {
  await pool.end();
}
