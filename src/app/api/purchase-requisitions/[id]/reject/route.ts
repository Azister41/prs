import { route, readJson } from '@/lib/api';
import { rejectBody } from '@/server/validators';
import { decide } from '@/server/services/approvalService';

export const POST = route({ roles: ['DEPARTMENT_HEAD', 'FINANCE_MANAGER', 'PURCHASING', 'ADMIN'] }, async ({ req, params, actor }) => {
  const { note } = await readJson(req, rejectBody);
  return { message: 'PR ditolak', data: await decide(params.id, actor, { decision: 'REJECT', note }) };
});
