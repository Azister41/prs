import { z } from 'zod';
import { route, readJson, readQuery } from '@/lib/api';
import { listQuery } from '@/lib/pagination';
import { grCreate } from '@/server/validators';
import { createGR, listGR } from '@/server/services/goodsReceiptService';

const q = listQuery.extend({ status: z.string().optional(), purchaseOrderId: z.string().optional(), warehouseId: z.string().optional() });
const READ = ['WAREHOUSE', 'PURCHASING', 'FINANCE_MANAGER', 'ADMIN', 'MANAGEMENT'] as const;

export const GET = route({ roles: READ }, async ({ req }) => {
  const { rows, meta } = await listGR(readQuery(req, q));
  return { message: 'Data goods receipt', data: rows, meta };
});
export const POST = route({ roles: ['WAREHOUSE'] }, async ({ req, actor }) => ({
  message: 'Goods receipt draft dibuat', status: 201, data: await createGR(actor, await readJson(req, grCreate)) }));
