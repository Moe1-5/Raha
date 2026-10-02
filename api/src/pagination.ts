import { z } from 'zod';

export const pageFields = {
  limit: z.coerce.number().int().min(1).max(200).default(200),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0)
};
export type Page = { limit: number; offset: number };
export const defaultPage: Page = { limit: 200, offset: 0 };
export function pageResult<Key extends string, Row>(key: Key, rows: Row[], page: Page) {
  const hasMore = rows.length > page.limit;
  return { [key]: rows.slice(0, page.limit), pagination: {
    ...page, hasMore, nextOffset: hasMore ? page.offset + page.limit : null
  } } as Record<Key, Row[]> & { pagination: Page & { hasMore: boolean; nextOffset: number | null } };
}
