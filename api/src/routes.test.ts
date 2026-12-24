import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Independent snapshot of the API contract before the modular route refactor.
const expectedEndpoints = [
  {"method":"GET","url":"/v1/admin/booking-email-preferences","developmentOnly":false},
  {"method":"PUT","url":"/v1/admin/booking-email-preferences","developmentOnly":false},
  {"method":"GET","url":"/v1/hotel-check-in","developmentOnly":false},
  {"method":"POST","url":"/v1/hotel-check-in","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/hotels/:hotelId/booking-emails","developmentOnly":false},
  {"method":"PUT","url":"/v1/admin/hotels/:hotelId/booking-emails","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/hotels/:hotelId/images","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/hotels/:hotelId/images","developmentOnly":false},
  {"method":"GET","url":"/v1/hotel-images/:imageId","developmentOnly":false},
  {"method":"GET","url":"/v1/cities","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/cities","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/payouts","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/payouts/:payoutId","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/payouts","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/payouts/:payoutId/action","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/finance/config","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/refund-payments","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/refunds","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/refunds","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/refunds/:refundId/action","developmentOnly":false},
  {"method":"GET","url":"/v1/bookings/:bookingId/refunds","developmentOnly":false},
  {"method":"GET","url":"/v1/bookings/:bookingId/cancellations","developmentOnly":false},
  {"method":"POST","url":"/v1/bookings/:bookingId/cancellations","developmentOnly":false},
  {"method":"POST","url":"/v1/bookings/:bookingId/cancellations/:requestId/withdraw","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/cancellations","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/cancellations/:requestId/decision","developmentOnly":false},
  {"method":"POST","url":"/v1/access/password-reset","developmentOnly":false},
  {"method":"POST","url":"/v1/access/password-reset/verify","developmentOnly":false},
  {"method":"POST","url":"/v1/customer/password","developmentOnly":false},
  {"method":"PATCH","url":"/v1/customer/me","developmentOnly":false},
  {"method":"GET","url":"/v1/hotel-content","developmentOnly":false},
  {"method":"PUT","url":"/v1/admin/hotels/:hotelId/content","developmentOnly":false},
  {"method":"POST","url":"/v1/access/login","developmentOnly":false},
  {"method":"POST","url":"/v1/access/verify","developmentOnly":false},
  {"method":"POST","url":"/v1/access/register","developmentOnly":false},
  {"method":"GET","url":"/health","developmentOnly":false},
  {"method":"GET","url":"/v1/hotels","developmentOnly":false},
  {"method":"GET","url":"/v1/availability","developmentOnly":false},
  {"method":"POST","url":"/v1/holds","developmentOnly":false},
  {"method":"GET","url":"/v1/checkout/config","developmentOnly":false},
  {"method":"POST","url":"/v1/checkout-sessions","developmentOnly":false},
  {"method":"GET","url":"/v1/checkout-sessions/:checkoutId","developmentOnly":false},
  {"method":"POST","url":"/v1/checkout-sessions/:checkoutId/confirm","developmentOnly":false},
  {"method":"POST","url":"/v1/webhooks/moyasar","developmentOnly":false},
  {"method":"POST","url":"/v1/dev/checkout-sessions/:checkoutId/complete","developmentOnly":true},
  {"method":"POST","url":"/v1/booking-access/requests","developmentOnly":false},
  {"method":"POST","url":"/v1/booking-access/verify","developmentOnly":false},
  {"method":"POST","url":"/v1/customer-access/requests","developmentOnly":false},
  {"method":"POST","url":"/v1/customer-access/verify","developmentOnly":false},
  {"method":"GET","url":"/v1/customer/me","developmentOnly":false},
  {"method":"POST","url":"/v1/customer/logout","developmentOnly":false},
  {"method":"GET","url":"/v1/customer/bookings","developmentOnly":false},
  {"method":"POST","url":"/v1/customer/bookings/:bookingId/claim","developmentOnly":false},
  {"method":"GET","url":"/v1/bookings/:bookingId","developmentOnly":false},
  {"method":"POST","url":"/v1/bookings/:bookingId/support","developmentOnly":false},
  {"method":"GET","url":"/v1/bookings/:bookingId/support","developmentOnly":false},
  {"method":"POST","url":"/v1/bookings/:bookingId/support/:threadId/replies","developmentOnly":false},
  {"method":"GET","url":"/v1/bookings/:bookingId/support/:threadId","developmentOnly":false},
  {"method":"POST","url":"/v1/auth/login","developmentOnly":false},
  {"method":"GET","url":"/v1/auth/me","developmentOnly":false},
  {"method":"POST","url":"/v1/auth/logout","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/hotels","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/hotels","developmentOnly":false},
  {"method":"PATCH","url":"/v1/admin/hotels/:hotelId","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/hotels/:hotelId/room-types","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/hotels/:hotelId/room-types","developmentOnly":false},
  {"method":"PATCH","url":"/v1/admin/room-types/:roomTypeId","developmentOnly":false},
  {"method":"PUT","url":"/v1/admin/room-types/:roomTypeId/inventory/:stayDate","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/hotels/:hotelId/inventory","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/bookings","developmentOnly":false},
  {"method":"POST","url":"/v1/auth/password","developmentOnly":false},
  {"method":"PUT","url":"/v1/admin/room-types/:roomTypeId/inventory","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/bookings/:bookingId","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/reports","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/customers","developmentOnly":false},
  {"method":"PATCH","url":"/v1/admin/customers/:customerId","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/staff/:staffId/reset-credentials","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/staff","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/staff","developmentOnly":false},
  {"method":"PATCH","url":"/v1/admin/staff/:staffId","developmentOnly":false},
  {"method":"PUT","url":"/v1/admin/staff/:staffId/hotels","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/audit","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/support","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/payment-exceptions","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/payment-exceptions/:exceptionId/resolve","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/settlements","developmentOnly":false},
  {"method":"PATCH","url":"/v1/admin/settlements/:settlementId","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/support/:threadId","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/support/:threadId/replies","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/support/:threadId/close","developmentOnly":false},
  {"method":"GET","url":"/v1/admin/notifications","developmentOnly":false},
  {"method":"POST","url":"/v1/admin/notifications/:notificationId/retry","developmentOnly":false},
  {"method":"GET","url":"/v1/staff/hotels","developmentOnly":false},
  {"method":"GET","url":"/v1/staff/hotels/:hotelId/room-types","developmentOnly":false},
  {"method":"PUT","url":"/v1/staff/hotels/:hotelId/room-types/:roomTypeId/blocks/:stayDate","developmentOnly":false},
  {"method":"GET","url":"/v1/staff/hotels/:hotelId/inventory","developmentOnly":false},
  {"method":"GET","url":"/v1/staff/hotels/:hotelId/stays","developmentOnly":false},
  {"method":"POST","url":"/v1/staff/hotels/:hotelId/bookings/:bookingId/:action","developmentOnly":false},
  {"method":"GET","url":"/v1/dev/status","developmentOnly":true},
  {"method":"POST","url":"/v1/dev/mock-payments","developmentOnly":true},
] as const;

for (const mode of ['development', 'production']) {
  test(`feature modules preserve route registration and HTTP guards in ${mode}`, () => {
    // Separate processes exercise configuration captured at module import time.
    // The deliberately unreachable DB ensures these checks require no database.
    const script = `
      import assert from 'node:assert/strict';
      import { buildApp } from './src/app.ts';
      import { pool } from './src/db.ts';
      const app = buildApp();
      const routes = ${JSON.stringify(expectedEndpoints)};
      try {
        await app.ready();
        for (const route of routes) {
          const expected = !route.developmentOnly || process.env.NODE_ENV !== 'production';
          assert.equal(app.hasRoute({ method: route.method, url: route.url }), expected,
            route.method + ' ' + route.url);
        }
        const denied = await app.inject({ method: 'GET', url: '/v1/admin/hotels' });
        assert.equal(denied.statusCode, 401);
        assert.deepEqual(denied.json(), { error: 'Authentication required' });
        assert.equal(denied.headers['cache-control'], 'no-store');
        assert.equal(denied.headers['x-content-type-options'], 'nosniff');
        assert.equal(denied.headers['referrer-policy'], 'no-referrer');
        const staff = await app.inject({ method: 'GET', url: '/v1/staff/hotels' });
        assert.equal(staff.statusCode, 401);
        const invalidSession = await app.inject({ method: 'GET', url: '/v1/auth/me',
          headers: { authorization: 'Bearer short' } });
        assert.equal(invalidSession.statusCode, 401);
        assert.deepEqual(invalidSession.json(), { error: 'Invalid session' });
        const malformed = await app.inject({ method: 'POST', url: '/v1/holds',
          headers: { 'content-type': 'application/json' }, payload: '{bad-json' });
        assert.equal(malformed.statusCode, 400);
        assert.deepEqual(malformed.json(), { error: 'Invalid request' });
        const oversized = await app.inject({ method: 'POST', url: '/v1/holds',
          headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ value: 'x'.repeat(65536) }) });
        assert.equal(oversized.statusCode, 413);
        assert.deepEqual(oversized.json(), { error: 'Request body is too large' });
        const unsupported = await app.inject({ method: 'POST', url: '/v1/holds',
          headers: { 'content-type': 'application/xml' }, payload: '<test />' });
        assert.equal(unsupported.statusCode, 415);
        assert.deepEqual(unsupported.json(), { error: 'Unsupported content type' });
        const disallowed = await app.inject({ method: 'GET', url: '/v1/admin/hotels',
          headers: { origin: 'https://untrusted.example.invalid' } });
        assert.equal(disallowed.statusCode, 403);
        const preflight = await app.inject({ method: 'OPTIONS', url: '/v1/holds',
          headers: { origin: 'https://review.example.invalid' } });
        assert.equal(preflight.statusCode, 204);
        assert.equal(preflight.headers['access-control-allow-origin'], 'https://review.example.invalid');
        assert.equal(preflight.headers['access-control-allow-headers'],
          'Authorization, Content-Type, Idempotency-Key, X-Checkout-Token, X-Booking-Token, X-Hotel-Check-In-Token');
      } finally {
        await app.close();
        await pool.end();
      }
    `;
    const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '--eval', script], {
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      env: {
        ...process.env,
        NODE_ENV: mode,
        DATABASE_URL: 'postgres://test:test@127.0.0.1:1/route_registration_only',
        ALLOWED_ORIGINS: 'https://review.example.invalid',
        TRUSTED_PROXY_ADDRESSES: '',
      },
      encoding: 'utf8',
      timeout: 20_000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr || result.stdout);
  });
}
