import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { HotelCard } from '../src/components/HotelCard';
import { HotelListingCard } from '../src/portal/customer/HotelListingCard';
import { hotelContent, hotelHref } from '../src/portal/customer/hotel-content';

test('compact homepage card links its full surface to the hotel, leaving map and booking actions separate', () => {
  const markup = renderToStaticMarkup(<HotelCard hotel="test-hotel" image="/photo.jpg" city="Makkah" label="Hotel" name="Test Hotel" description="Description" amenities={['Wi-Fi']} bookingLabel="View hotel & rooms" bookingHref="/hotels/test-hotel" mapLabel="View map" mapHref="https://maps.example.invalid/test" />);
  expect(markup).toContain('relative isolate');
  expect(markup).toContain('aria-label="View hotel &amp; rooms: Test Hotel"');
  expect(markup).toContain('absolute inset-0 z-10');
  expect(markup).toContain('focus-visible:outline');
  expect(markup).toContain('h-[31rem]');
  expect(markup).toContain('sm:h-[28rem]');
  expect(markup).toContain('h-40 shrink-0');
  expect(markup).toContain('mt-auto grid shrink-0');
  expect(markup.match(/href="\/hotels\/test-hotel"/g)).toHaveLength(2);
  expect(markup).toContain('href="https://maps.example.invalid/test" target="_blank" rel="noopener noreferrer" class="relative z-20');
  expect(markup).not.toMatch(/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<a\b/);
});

test('long hotel content uses a bounded preview instead of making a taller card', () => {
  const markup = renderToStaticMarkup(<HotelCard hotel="long" image="/photo.jpg" city="Makkah" label="Hotel" name="A long hotel name" description={'Long description '.repeat(100)} amenities={Array.from({length:12},(_,i)=>`Amenity ${i}`)} bookingLabel="View hotel & rooms" bookingHref="/hotels/long" mapLabel="View map" mapHref="https://maps.example.invalid/long" />);
  expect(markup).toContain('h-[31rem]');
  expect(markup).toContain('line-clamp-2');
  expect(markup).toContain('>+9</li>');
  expect(markup).not.toContain('Amenity 3');
  expect(markup).toContain('Amenity 2');
});

test('every listed hotel opens its own room page from the full-card link and existing button', () => {
  for (const hotel of hotelContent) {
    const markup = renderToStaticMarkup(<HotelListingCard hotel={hotel} online={true} />);
    const href = hotelHref(hotel.slug);
    expect(markup.split(`href="${href}"`).length - 1).toBe(2);
    expect(markup).toContain('absolute inset-0 z-10');
    expect(markup).toContain('aspect-video max-h-56');
    expect(markup).toContain('aria-label="عرض الفندق والغرف:');
    expect(markup).not.toMatch(/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<a\b/);
  }
});

test('non-bookable hotels and hotels without photos still open their details page', () => {
  const hotel = { ...hotelContent[0], slug: 'draft-photo', content: { description: ['', '', ''] as [string,string,string], photos: [], amenities: [] } };
  const markup = renderToStaticMarkup(<HotelListingCard hotel={hotel} online={false} />);
  expect(markup).toContain('href="/hotels/draft-photo"');
  expect(markup).toContain('اكتشف الفندق وتواصل معنا لتأكيد التوفر.');
  expect(markup).not.toContain('<img');
});
