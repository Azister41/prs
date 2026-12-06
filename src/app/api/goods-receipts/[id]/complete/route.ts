import { route } from '@/lib/api';
import { completeGR } from '@/server/services/goodsReceiptService';
export const POST = route({ roles: ['WAREHOUSE'] }, async ({ params, actor }) => ({
  message: 'Penerimaan barang selesai, stok diperbarui', data: await completeGR(params.id, actor) }));
