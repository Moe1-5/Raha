import { z } from 'zod';
import { ApiError } from '../errors.js';

export const uuid = z.uuid();

export const date = z.iso.date();

export const names = { nameAr: z.string().trim().min(2).max(150), nameEn: z.string().trim().min(2).max(150), nameTr: z.string().trim().min(2).max(150) };

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError(400, result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '));
  return result.data;
}
