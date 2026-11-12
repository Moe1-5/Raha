import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pool,transaction } from '../src/db.js';
import { hashPassword } from '../src/security.js';
import { demoSeedingEnabled } from '../src/demo-seed.js';
import { storeHotelImage } from '../src/hotel-images.js';
import { seedDemo } from '../src/demo-seed.js';
import { randomUUID } from 'node:crypto';

if(!demoSeedingEnabled()||new URL(process.env.DATABASE_URL!).pathname!=='/raha_demo')throw new Error('Startup is restricted to the isolated demo database');
const migrate=Bun.spawn(['bun','run','migrate'],{stdout:'inherit',stderr:'inherit'});if(await migrate.exited!==0)throw new Error('Demo migration failed');
const existing=(await pool.query("SELECT id FROM users WHERE email='demo-admin@example.invalid'")).rows[0];
if(!existing) {
  const data=JSON.parse(await readFile('/demo-catalogue/catalogue.json','utf8'));
  if(data.source!=='bundled-production-catalogue'||data.hotels.length!==6)throw new Error('Only the verified production baseline can initialize this demo');
  if(!process.env.DEMO_ADMIN_PASSWORD||!process.env.DEMO_ADMIN_TOTP||!process.env.DEMO_STAFF_PASSWORD||!process.env.DEMO_STAFF_TOTP)throw new Error('Configure new demo-only accounts before startup');
  const adminHash=await hashPassword(process.env.DEMO_ADMIN_PASSWORD),staffHash=await hashPassword(process.env.DEMO_STAFF_PASSWORD);
  const adminId=await transaction(async client=>{
    const admin=(await client.query("INSERT INTO users(email,password_hash,role,totp_secret,full_name) VALUES('demo-admin@example.invalid',$1,'admin',$2,'DEMO Administrator') RETURNING id",[adminHash,process.env.DEMO_ADMIN_TOTP])).rows[0].id;
    const staff=(await client.query("INSERT INTO users(email,password_hash,role,totp_secret,full_name) VALUES('demo-staff@example.invalid',$1,'hotel_staff',$2,'DEMO Hotel Staff') RETURNING id",[staffHash,process.env.DEMO_STAFF_TOTP])).rows[0].id;
    for(const hotel of data.hotels) {
      const id=(await client.query(`INSERT INTO hotels(slug,name_ar,name_en,name_tr,city,content,is_published,is_active) VALUES($1,$2,$3,$4,$5,$6,true,true)
        ON CONFLICT(slug) DO UPDATE SET name_ar=$2,name_en=$3,name_tr=$4,content=$6,is_published=true,is_active=true RETURNING id`,[hotel.slug,hotel.nameAr,hotel.nameEn,hotel.nameTr,hotel.city,JSON.stringify(hotel.content)])).rows[0].id;
      await client.query('INSERT INTO user_hotel_assignments(user_id,hotel_id) VALUES($1,$2)',[staff,id]);
      for(const [name,guests] of [['Double',2],['Triple',3],['Family',4]] as const) {
        const room=(await client.query("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests,is_active,photos) VALUES($1,$2,$3,$4,$5,true,$6) RETURNING id",[id,'غرفة تجريبية '+name,'DEMO '+name+' room','DEMO '+name+' oda',guests,JSON.stringify(hotel.content.photos.slice(0,2))])).rows[0].id;
        await client.query("INSERT INTO inventory_days(room_type_id,stay_date,allotment,price_halalas) SELECT $1,current_date+d,10000,20000 FROM generate_series(-60,90) d",[room]);
      }
    }
    for(const entry of data.media)await client.query('INSERT INTO site_media(slot,language,photos,updated_by) VALUES($1,$2,$3,$4)',[entry.slot,entry.language,JSON.stringify(entry.photos),admin]);
    return admin;
  });
  // Import the real bundled images into the demo libraries, not the review upload volume.
  for(const hotel of data.hotels) {
    const id=(await pool.query('SELECT id FROM hotels WHERE slug=$1',[hotel.slug])).rows[0].id;
    for(const photo of hotel.content.photos) {
      if(!/^\/assets\/[a-zA-Z0-9/_-]+\.(jpg|jpeg|png|webp|avif)$/i.test(photo.src))throw new Error('Unexpected non-production photo');
      await storeHotelImage(id,adminId,await readFile(resolve('/demo-public','.'+photo.src)));
    }
  }
  const unique=new Set<string>(data.media.flatMap((e:any)=>e.photos.map((p:any)=>p.src)));
  for(const src of unique) {
    if(!/^\/assets\/[a-zA-Z0-9/_-]+\.(jpg|jpeg|png|webp|avif)$/i.test(src))throw new Error('Unexpected non-production marketing image');
    await storeHotelImage(null,adminId,await readFile(resolve('/demo-public','.'+src)));
  }
  console.log('Created separate demo catalogue and new test accounts. No review data imported.');
} else console.log('Reusing existing isolated demo; no reset, account rotation or automatic reseeding.');
if(!(await pool.query('SELECT 1 FROM demo_seed_runs LIMIT 1')).rowCount) {
  const adminId=(await pool.query("SELECT id FROM users WHERE email='demo-admin@example.invalid'")).rows[0].id;
  await seedDemo({adminId,adminPassword:process.env.DEMO_ADMIN_PASSWORD!,profile:'preview',runId:randomUUID()});
  console.log('Initial synthetic dataset ready: 120 customers and 600 bookings.');
}
await pool.end();
