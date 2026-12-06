import { z } from 'zod';
import { route, readJson, readQuery } from '@/lib/api';
import { listQuery } from '@/lib/pagination';
import { poCreate } from '@/server/validators';
import { createFromPR, listPO } from '@/server/services/purchaseOrderService';

const q = listQuery.extend({ status: z.string().optional(), vendorId: z.string().optional(), purchaseRequisitionId: z.string().optional(),
  dateFrom: z.coerce.date().optional(), dateTo: z.coerce.date().optional() });

export const GET = route({}, async ({ req, actor }) => {
  const { rows, meta } = await listPO(actor, readQuery(req, q));
  return { message: 'Data PO berhasil diambil', data: rows, meta };
});
export const POST = route({ roles: ['PURCHASING'] }, async ({ req, actor }) => ({
  message: 'PO berhasil dibuat', status: 201, data: await createFromPR(actor, await readJson(req, poCreate)) }));
