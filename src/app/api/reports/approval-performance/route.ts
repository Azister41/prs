import { route, readQuery } from '@/lib/api';
import { REPORT_ROLES } from '@/lib/types';
import { approvalPerformance, reportQuery } from '@/server/reports';

export const GET = route({ roles: REPORT_ROLES }, async ({ req, actor }) => ({
  message: 'Laporan approval-performance', data: await approvalPerformance(actor, readQuery(req, reportQuery)) }));
