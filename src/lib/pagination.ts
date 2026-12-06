import { z } from 'zod';

export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional(),
  sortBy: z.string().optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export const pageMeta = (page: number, limit: number, total: number) => ({
  page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)),
});

export function buildOrderBy(sortBy: string | undefined, allowed: string[], order: 'asc' | 'desc', fallback = 'createdAt') {
  const field = sortBy && allowed.includes(sortBy) ? sortBy : fallback;
  return { [field]: order };
}

// "a,b" -> { in: [a,b] }, "a" -> a
export const csvFilter = (v?: string) => {
  if (!v) return undefined;
  const parts = v.split(',').map((s) => s.trim()).filter(Boolean);
  return parts.length > 1 ? { in: parts } : parts[0];
};
