import { route, readQuery } from '@/lib/api';
import { REPORT_ROLES } from '@/lib/types';
import { topRequestedItems, reportQuery } from '@/server/reports';

export const GET = route({ roles: REPORT_ROLES }, async ({ req, actor }) => ({
  message: 'Laporan top-requested-items', data: await topRequestedItems(actor, readQuery(req, reportQuery)) }));
