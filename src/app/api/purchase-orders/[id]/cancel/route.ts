import { route, readJson } from '@/lib/api';
import { cancelBody } from '@/server/validators';
import { cancelPO } from '@/server/services/purchaseOrderService';
export const POST = route({ roles: ['PURCHASING', 'ADMIN'] }, async ({ req, params, actor }) => {
  const { reason } = await readJson(req, cancelBody);
  return { message: 'PO dibatalkan', data: await cancelPO(params.id, actor, reason) };
});
