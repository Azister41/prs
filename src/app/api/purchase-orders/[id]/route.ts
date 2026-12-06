import { route, readJson } from '@/lib/api';
import { poUpdate } from '@/server/validators';
import { getPO, updatePO } from '@/server/services/purchaseOrderService';

export const GET = route({}, async ({ params, actor }) => ({ message: 'OK', data: await getPO(params.id, actor) }));
export const PATCH = route({ roles: ['PURCHASING'] }, async ({ req, params, actor }) => ({
  message: 'PO berhasil diperbarui', data: await updatePO(params.id, actor, await readJson(req, poUpdate)) }));
