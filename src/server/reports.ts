import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { Actor } from '@/lib/types';

export const reportQuery = z.object({
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  departmentId: z.string().optional(),
  status: z.string().optional(),
  categoryId: z.string().optional(),
});
export type ReportQ = z.infer<typeof reportQuery>;

/** Kepala departemen hanya boleh melihat departemennya sendiri. */
export function normalize(a: Actor, q: ReportQ) {
  const from = q.dateFrom ?? new Date(new Date().getFullYear(), 0, 1);
  const to = q.dateTo ?? new Date();
  const departmentId = a.role === 'DEPARTMENT_HEAD' ? a.departmentId ?? '__none__' : q.departmentId;
  return { from, to, departmentId, status: q.status, categoryId: q.categoryId };
}
const deptSql = (id?: string) => (id ? Prisma.sql`AND pr."departmentId" = ${id}` : Prisma.empty);

export async function spendingByDepartment(a: Actor, q: ReportQ) {
  const f = normalize(a, q);
  return prisma.$queryRaw`
    SELECT d.id, d.name, d.code, COUNT(DISTINCT po.id)::int AS "poCount",
           COALESCE(SUM(po."grandTotal"), 0)::float AS "totalSpending"
    FROM "PurchaseOrder" po
    JOIN "PurchaseRequisition" pr ON pr.id = po."purchaseRequisitionId"
    JOIN "Department" d ON d.id = pr."departmentId"
    WHERE po.status <> 'CANCELLED' AND po."orderDate" BETWEEN ${f.from} AND ${f.to} ${deptSql(f.departmentId)}
    GROUP BY d.id ORDER BY "totalSpending" DESC`;
}

export async function topRequestedItems(a: Actor, q: ReportQ) {
  const f = normalize(a, q);
  const cat = f.categoryId ? Prisma.sql`AND i."categoryId" = ${f.categoryId}` : Prisma.empty;
  return prisma.$queryRaw`
    SELECT i.code, pri."itemNameSnapshot" AS name, COUNT(*)::int AS "requestCount", SUM(pri.quantity)::float AS "totalQuantity",
           COALESCE(SUM(pri."estimatedTotalPrice"), 0)::float AS "estimatedValue"
    FROM "PurchaseRequisitionItem" pri
    JOIN "PurchaseRequisition" pr ON pr.id = pri."purchaseRequisitionId"
    LEFT JOIN "Item" i ON i.id = pri."itemId"
    WHERE pr.status NOT IN ('DRAFT','CANCELLED') AND pr."createdAt" BETWEEN ${f.from} AND ${f.to} ${deptSql(f.departmentId)} ${cat}
    GROUP BY i.code, pri."itemNameSnapshot" ORDER BY "requestCount" DESC LIMIT 10`;
}

export async function approvalPerformance(a: Actor, q: ReportQ) {
  const f = normalize(a, q);
  const byLevel = await prisma.$queryRaw`
    SELECT ap.level, COUNT(*)::int AS "decided",
           COUNT(*) FILTER (WHERE ap.status = 'REJECTED')::int AS "rejected",
           ROUND((AVG(EXTRACT(EPOCH FROM (ap."decidedAt" - ap."createdAt"))) / 3600)::numeric, 2)::float AS "avgHours"
    FROM "Approval" ap JOIN "PurchaseRequisition" pr ON pr.id = ap."purchaseRequisitionId"
    WHERE ap.status <> 'PENDING' AND ap."decidedAt" BETWEEN ${f.from} AND ${f.to} ${deptSql(f.departmentId)}
    GROUP BY ap.level`;
  const byApprover = await prisma.$queryRaw`
    SELECT u.id, u.name, ap.level, COUNT(*)::int AS "decided",
           ROUND((AVG(EXTRACT(EPOCH FROM (ap."decidedAt" - ap."createdAt"))) / 3600)::numeric, 2)::float AS "avgHours"
    FROM "Approval" ap JOIN "User" u ON u.id = ap."approverId" JOIN "PurchaseRequisition" pr ON pr.id = ap."purchaseRequisitionId"
    WHERE ap.status <> 'PENDING' AND ap."decidedAt" BETWEEN ${f.from} AND ${f.to} ${deptSql(f.departmentId)}
    GROUP BY u.id, u.name, ap.level ORDER BY "avgHours" DESC`;
  return { byLevel, byApprover };
}
