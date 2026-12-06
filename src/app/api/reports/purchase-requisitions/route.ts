import { route, readQuery } from '@/lib/api';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { REPORT_ROLES } from '@/lib/types';
import { normalize, reportQuery } from '@/server/reports';
import { listWhere } from '@/server/services/prService';

export const GET = route({ roles: REPORT_ROLES }, async ({ req, actor }) => {
  const f = normalize(actor, readQuery(req, reportQuery));
  const where = listWhere(actor, { status: f.status, departmentId: f.departmentId, dateFrom: f.from, dateTo: f.to });
  const [byStatus, byMonth] = await Promise.all([
    prisma.purchaseRequisition.groupBy({ by: ['status'], where, _count: { _all: true }, _sum: { estimatedTotal: true } }),
    prisma.$queryRaw`SELECT to_char(date_trunc('month', pr."createdAt"), 'YYYY-MM') AS month, COUNT(*)::int AS count,
        COALESCE(SUM(pr."estimatedTotal"),0)::float AS "estimatedTotal"
      FROM "PurchaseRequisition" pr WHERE pr.status <> 'DRAFT' AND pr."createdAt" BETWEEN ${f.from} AND ${f.to}
      ${f.departmentId ? Prisma.sql`AND pr."departmentId" = ${f.departmentId}` : Prisma.empty}
      GROUP BY 1 ORDER BY 1`,
  ]);
  return { message: 'Laporan PR', data: { byStatus, byMonth } };
});
