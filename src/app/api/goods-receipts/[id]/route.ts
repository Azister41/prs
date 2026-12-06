import { route } from '@/lib/api';
import { getGR } from '@/server/services/goodsReceiptService';
export const GET = route({ roles: ['WAREHOUSE', 'PURCHASING', 'FINANCE_MANAGER', 'ADMIN', 'MANAGEMENT'] }, async ({ params }) => ({ message: 'OK', data: await getGR(params.id) }));
