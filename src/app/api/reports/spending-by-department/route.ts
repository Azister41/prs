import { route, readQuery } from '@/lib/api';
import { REPORT_ROLES } from '@/lib/types';
import { spendingByDepartment, reportQuery } from '@/server/reports';

export const GET = route({ roles: REPORT_ROLES }, async ({ req, actor }) => ({
  message: 'Laporan spending-by-department', data: await spendingByDepartment(actor, readQuery(req, reportQuery)) }));
