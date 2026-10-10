import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { databaseUrl, isProduction } from './config.js';
import { tokenHash } from './security.js';

test('admin hotel content persists, publishes independently, hides drafts and denies staff/public mutations', async () => {
  assert.ok(!isProduction && /^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname), 'Dedicated disposable remaining-work test database required');
  const app = buildApp();
  async function user(role: string) {
    const id = (await pool.query("INSERT INTO users(email,password_hash,totp_secret,role) VALUES($1,'unused','unused',$2) RETURNING id", [`content-${randomUUID()}@example.invalid`, role])).rows[0].id;
    const token = randomBytes(32).toString('base64url');
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')", [id, tokenHash(token)]);
    return { authorization: `Bearer ${token}` };
  }
  try {
    const admin = await user('admin'), staff = await user('hotel_staff'), slug = `content-${randomUUID()}`;
    const created = await app.inject({ method: 'POST', url: '/v1/admin/hotels', headers: admin, payload: { slug, nameAr: 'فندق الاختبار', nameEn: 'Content Test Hotel', nameTr: 'Test Otel', city: 'madinah' } });
    assert.equal(created.statusCode, 201, created.body);
    const id = created.json().id;
    const content = { description: ['وصف', 'Description', 'Açıklama'], photos: [{ src: '/assets/room.jpg', label: ['غرفة', 'Room', 'Oda'] }], amenities: [['مصعد', 'Lift', 'Asansör']] };
    const url = `/v1/admin/hotels/${id}/content`;
    assert.equal((await app.inject({ method: 'PUT', url, payload: content })).statusCode, 401);
    assert.equal((await app.inject({ method: 'PUT', url, headers: staff, payload: content })).statusCode, 403);
    assert.equal((await app.inject({ method: 'PUT', url, headers: admin, payload: { ...content, photos: [{ ...content.photos[0], src: 'javascript:alert(1)' }] } })).statusCode, 400);
    const saved = await app.inject({ method: 'PUT', url, headers: admin, payload: content });
    assert.equal(saved.statusCode, 200, saved.body);
    assert.deepEqual(saved.json().content, content);
    assert.equal((await app.inject({ url: '/v1/hotel-content' })).json().hotels.some((h: { id: string }) => h.id === id), false);
    const publish = await app.inject({ method: 'PATCH', url: `/v1/admin/hotels/${id}`, headers: admin, payload: { isPublished: true } });
    assert.equal(publish.statusCode, 200, publish.body); assert.equal(publish.json().isActive, false);
    const publicHotel = (await app.inject({ url: '/v1/hotel-content' })).json().hotels.find((h: { id: string }) => h.id === id);
    assert.deepEqual(publicHotel.content, content); assert.equal(publicHotel.isActive, undefined);
    assert.equal((await app.inject({ url: '/v1/hotels' })).json().hotels.some((h: { id: string }) => h.id === id), false);
    assert.equal((await app.inject({ method: 'PATCH', url: `/v1/admin/hotels/${id}`, headers: admin, payload: { isActive: true } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'PATCH', url: `/v1/admin/hotels/${id}`, headers: admin, payload: { isPublished: false } })).statusCode, 400);
    assert.equal((await app.inject({ method: 'PATCH', url: `/v1/admin/hotels/${id}`, headers: admin, payload: { isActive: false, isPublished: false } })).statusCode, 200);
    assert.equal((await app.inject({ url: '/v1/hotel-content' })).json().hotels.some((h: { id: string }) => h.id === id), false);
    assert.equal((await pool.query("SELECT count(*) FROM inventory_days i JOIN room_types r ON r.id=i.room_type_id WHERE r.hotel_id=$1", [id])).rows[0].count, '0');
  } finally { await app.close(); await pool.end(); }
});
