import { route } from '@/lib/api';
import { issuePO } from '@/server/services/purchaseOrderService';
export const POST = route({ roles: ['PURCHASING'] }, async ({ params, actor }) => ({ message: 'PO diterbitkan', data: await issuePO(params.id, actor) }));
