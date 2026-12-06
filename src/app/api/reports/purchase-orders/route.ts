import { route, readQuery } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { REPORT_ROLES } from '@/lib/types';
import { normalize, reportQuery } from '@/server/reports';

export const GET = route({ roles: REPORT_ROLES }, async ({ req, actor }) => {
  const f = normalize(actor, readQuery(req, reportQuery));
  const where = { orderDate: { gte: f.from, lte: f.to }, ...(f.status ? { status: f.status as any } : {}),
    ...(f.departmentId ? { purchaseRequisition: { departmentId: f.departmentId } } : {}) };
  const [byStatus, byVendor] = await Promise.all([
    prisma.purchaseOrder.groupBy({ by: ['status'], where, _count: { _all: true }, _sum: { grandTotal: true } }),
    prisma.purchaseOrder.groupBy({ by: ['vendorId'], where: { ...where, status: { not: 'CANCELLED' } }, _count: { _all: true }, _sum: { grandTotal: true }, orderBy: { _sum: { grandTotal: 'desc' } }, take: 10 }),
  ]);
  const vendors = await prisma.vendor.findMany({ where: { id: { in: byVendor.map((v) => v.vendorId) } }, select: { id: true, name: true } });
  return { message: 'Laporan PO', data: { byStatus, topVendors: byVendor.map((v) => ({ ...v, vendorName: vendors.find((x) => x.id === v.vendorId)?.name })) } };
});
