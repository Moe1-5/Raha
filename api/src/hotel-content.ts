import { z } from 'zod';
import { uploadedImagePattern } from './hotel-image-urls.js';

/** Browser URLs only. Never download URLs supplied by admins on the API server. */
export function safeHotelImageUrl(value: string): boolean {
  if (uploadedImagePattern.test(value)) return true;
  if (/^\/assets\/[a-zA-Z0-9/_-]+\.(?:jpe?g|png|webp|avif)$/i.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash;
  } catch { return false; }
}
const text = z.string().trim().max(6000);
const localized = z.tuple([text, text, text]);
export const photosSchema=z.array(z.object({src:z.string().trim().max(2048).refine(safeHotelImageUrl,'Use an HTTPS image URL or a local /assets/ image'),label:z.tuple([z.string().trim().min(1).max(150),z.string().trim().min(1).max(150),z.string().trim().min(1).max(150)])}).strict()).max(24).refine(photos=>new Set(photos.map(p=>p.src)).size===photos.length,'Photo URLs must be different');
export const hotelContentSchema = z.object({
  description: localized,
  amenities: z.array(z.tuple([z.string().trim().min(1).max(150), z.string().trim().min(1).max(150), z.string().trim().min(1).max(150)])).max(30),
  photos: photosSchema,
}).strict().refine(value => new Set(value.photos.map(photo => photo.src)).size === value.photos.length, 'Photo URLs must be different');
