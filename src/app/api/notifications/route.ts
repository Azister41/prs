import { z } from 'zod';
import { route, readQuery } from '@/lib/api';
import { pageMeta } from '@/lib/pagination';
import { listNotifications } from '@/server/services/notificationService';

export const GET = route({}, async ({ req, actor }) => {
  const q = readQuery(req, z.object({ page: z.coerce.number().default(1), limit: z.coerce.number().max(100).default(20), unreadOnly: z.enum(['true', 'false']).default('false') }));
  const [rows, total] = await listNotifications(actor.id, q.page, q.limit, q.unreadOnly === 'true');
  return { message: 'OK', data: rows, meta: pageMeta(q.page, q.limit, total) };
});
