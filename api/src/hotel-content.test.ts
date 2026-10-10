import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hotelContentSchema, safeHotelImageUrl } from './hotel-content.js';

test('hotel images reject executable, relative and credentialed URLs', () => {
  for (const value of ['/assets/hotels/verta/room-1.jpg', 'https://images.example.invalid/room.jpg?version=2', '/v1/hotel-images/ff7100df-70b7-4cbf-9969-c004d53a18a4']) assert.equal(safeHotelImageUrl(value), true);
  for (const value of ['javascript:alert(1)', 'data:image/svg+xml,test', '//untrusted.example/image.jpg', 'http://example.invalid/room.jpg', '/assets/../private.jpg', '/assets/a.svg', 'https://user:password@example.invalid/room.jpg', 'https://example.invalid/image.jpg#secret']) assert.equal(safeHotelImageUrl(value), false, value);
});
test('uploaded-image references require a canonical identifier, never traversal or a token',()=>{
  for (const value of ['/v1/hotel-images/../private','/v1/hotel-images/not-a-uuid','/v1/hotel-images/ff7100df-70b7-4cbf-9969-c004d53a18a4?token=secret']) assert.equal(safeHotelImageUrl(value),false);
});
test('hotel content is bounded and contains distinct photographs, not executable HTML', () => {
  const value = { description: ['Plain text <script> is rendered as text', '', ''], amenities: [['واي فاي', 'Wi-Fi', 'Wi-Fi']], photos: [{ src: '/assets/room.jpg', label: ['غرفة', 'Room', 'Oda'] }] };
  assert.equal(hotelContentSchema.safeParse(value).success, true);
  assert.equal(hotelContentSchema.safeParse({ ...value, photos: [value.photos[0], value.photos[0]] }).success, false);
  assert.equal(hotelContentSchema.safeParse({ ...value, photos: Array.from({ length: 25 }, (_, i) => ({ ...value.photos[0], src: `/assets/room-${i}.jpg` })) }).success, false);
  assert.equal(hotelContentSchema.safeParse({ ...value, html: '<script>' }).success, false);
});
