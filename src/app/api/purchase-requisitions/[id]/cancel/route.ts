import { route, readJson } from '@/lib/api';
import { cancelBody } from '@/server/validators';
import { cancelPR } from '@/server/services/prService';

export const POST = route({ roles: ['REQUESTOR', 'DEPARTMENT_HEAD', 'WAREHOUSE', 'PURCHASING', 'ADMIN'] }, async ({ req, params, actor }) => {
  const { reason } = await readJson(req, cancelBody);
  return { message: 'PR dibatalkan', data: await cancelPR(params.id, actor, reason) };
});
