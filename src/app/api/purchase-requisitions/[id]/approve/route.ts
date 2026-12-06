import { route, readJson } from '@/lib/api';
import { approveBody } from '@/server/validators';
import { decide } from '@/server/services/approvalService';

export const POST = route({ roles: ['DEPARTMENT_HEAD', 'FINANCE_MANAGER', 'PURCHASING', 'ADMIN'] }, async ({ req, params, actor }) => {
  const { note } = await readJson(req, approveBody);
  return { message: 'PR berhasil disetujui', data: await decide(params.id, actor, { decision: 'APPROVE', note }) };
});
