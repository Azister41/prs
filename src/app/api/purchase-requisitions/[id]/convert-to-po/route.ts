import { route, readJson } from '@/lib/api';
import { poCreate } from '@/server/validators';
import { createFromPR } from '@/server/services/purchaseOrderService';

export const POST = route({ roles: ['PURCHASING'] }, async ({ req, params, actor }) => {
  const body = await readJson(req, poCreate.omit({ purchaseRequisitionId: true }));
  return { message: 'PO berhasil dibuat dari PR', status: 201, data: await createFromPR(actor, { ...body, purchaseRequisitionId: params.id }) };
});
