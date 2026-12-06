import { z } from 'zod';
import ExcelJS from 'exceljs';
import { route, readQuery } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { REPORT_ROLES } from '@/lib/types';
import { AppError } from '@/lib/errors';
import { normalize, reportQuery } from '@/server/reports';
import { listWhere } from '@/server/services/prService';
import { withTx } from '@/server/tx';
import { audit } from '@/server/services/auditService';

export const GET = route({ roles: REPORT_ROLES }, async ({ req, actor }) => {
  const q = readQuery(req, reportQuery.extend({ format: z.enum(['xlsx']).default('xlsx') }));
  const f = normalize(actor, q);
  const rows = await prisma.purchaseRequisition.findMany({
    where: listWhere(actor, { status: f.status, departmentId: f.departmentId, dateFrom: f.from, dateTo: f.to }),
    orderBy: { createdAt: 'desc' }, take: 10000,
    include: { requestor: { select: { name: true } }, department: { select: { name: true } } },
  });
  if (rows.length === 10000) throw new AppError(422, 'Terlalu banyak data, persempit filter periode');

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Purchase Requisition');
  ws.columns = [
    { header: 'No. PR', key: 'prNumber', width: 18 }, { header: 'Judul', key: 'title', width: 36 },
    { header: 'Requestor', key: 'requestor', width: 22 }, { header: 'Departemen', key: 'department', width: 20 },
    { header: 'Prioritas', key: 'priority', width: 11 }, { header: 'Status', key: 'status', width: 28 },
    { header: 'Tgl Dibutuhkan', key: 'neededDate', width: 15 }, { header: 'Estimasi Total', key: 'estimatedTotal', width: 18 },
    { header: 'Total Final', key: 'finalTotal', width: 18 }, { header: 'Dibuat', key: 'createdAt', width: 18 },
  ];
  ws.getRow(1).font = { bold: true };
  rows.forEach((r) => ws.addRow({ prNumber: r.prNumber, title: r.title, requestor: r.requestor.name, department: r.department.name,
    priority: r.priority, status: r.status, neededDate: r.neededDate, estimatedTotal: Number(r.estimatedTotal),
    finalTotal: r.finalTotal ? Number(r.finalTotal) : null, createdAt: r.createdAt }));
  ws.getColumn('estimatedTotal').numFmt = '#,##0.00'; ws.getColumn('finalTotal').numFmt = '#,##0.00';
  ws.getColumn('neededDate').numFmt = 'dd/mm/yyyy'; ws.getColumn('createdAt').numFmt = 'dd/mm/yyyy hh:mm';
  ws.views = [{ state: 'frozen', ySplit: 1 }];

  await withTx((tx) => audit(tx, actor, { action: 'REPORT_EXPORTED', entityType: 'Report', entityId: 'purchase-requisitions', after: { rows: rows.length, ...f } }));
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="PR-report-${new Date().toISOString().slice(0, 10)}.xlsx"` } });
});
