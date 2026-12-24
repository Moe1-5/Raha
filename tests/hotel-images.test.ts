import {test,expect} from 'bun:test';
import {hotelImageSrc,apiBase} from '../src/portal/api';
import {localizeError} from '../src/portal/shared/error-messages';

test('uploaded images resolve through the API base without rewriting existing photographs',()=>{
  const image='/v1/hotel-images/ff7100df-70b7-4cbf-9969-c004d53a18a4';
  expect(hotelImageSrc(image)).toBe(`${apiBase}${image}`);
  expect(hotelImageSrc('/assets/room.jpg')).toBe('/assets/room.jpg');
  expect(hotelImageSrc('https://images.example.invalid/room.jpg')).toBe('https://images.example.invalid/room.jpg');
});
test('image upload errors are Arabic in Arabic and unchanged in English',()=>{
  for(const error of ['Image must be no larger than 5 MB','Choose uploaded images belonging to this hotel','Upload a valid non-animated JPEG, PNG or WebP image (up to 20 megapixels)','Too many image uploads. Please try again shortly.']) {
    expect(localizeError(error,'ar')).not.toBe(error);expect(localizeError(error,'en')).toBe(error);
  }
  expect(localizeError('Image storage is unavailable. Please try again.','ar')).toContain('تخزين الصور');
});
