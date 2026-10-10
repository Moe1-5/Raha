import { describe, test, expect } from 'bun:test';
import { resolveHotelContent, hotelContent } from '../src/portal/customer/hotel-content';

describe('admin hotel presentation', () => {
  test('keeps known photographs until explicitly edited, with database names authoritative', () => {
    const old = hotelContent[0], result = resolveHotelContent({ ...old, nameEn: 'Updated Name', content: null });
    expect(result.nameEn).toBe('Updated Name'); expect(result.photos).toEqual(old.photos);
  });
  test('explicit empty gallery removes fallback photos, and custom hotels need no hard-coded entry', () => {
    const content = { description: ['عربي', 'English', 'Türkçe'] as [string, string, string], photos: [], amenities: [] };
    expect(resolveHotelContent({ ...hotelContent[0], content }).photos).toEqual([]);
    expect(resolveHotelContent({ id: 'new', slug: 'new', nameAr: 'جديد', nameEn: 'New', nameTr: 'Yeni', city: 'madinah', content }).description).toEqual(content.description);
  });
});
