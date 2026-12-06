import { z } from 'zod';
import { route, readQuery } from '@/lib/api';
import { pageMeta } from '@/lib/pagination';
import { approvalQueue } from '@/server/services/approvalService';

export const GET = route({ roles: ['DEPARTMENT_HEAD', 'FINANCE_MANAGER', 'PURCHASING', 'ADMIN'] }, async ({ req, actor }) => {
  const q = readQuery(req, z.object({ page: z.coerce.number().default(1), limit: z.coerce.number().max(100).default(10) }));
  const [rows, total] = await approvalQueue(actor, q.page, q.limit);
  return { message: 'Antrean approval', data: rows, meta: pageMeta(q.page, q.limit, total) };
});
