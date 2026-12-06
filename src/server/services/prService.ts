import { Prisma } from '@prisma/client';
import { prisma, Tx } from '@/lib/prisma';
import type { Actor } from '@/lib/types';
import { badRequest, conflict, forbidden, notFound } from '@/lib/errors';
import { buildOrderBy, csvFilter, pageMeta } from '@/lib/pagination';
import type { z } from 'zod';
import { withTx } from '../tx';
import { getSetting, SETTINGS } from '../settings';
import { audit } from './auditService';
import { nextNumber } from './numberService';
import { startFlow } from './approvalService';
import { transitionPR } from './prStateMachine';
import type { PRItemInput, prListQuery } from '../validators';

const D = Prisma.Decimal;
const PURCHASING_VISIBLE = ['PENDING_PURCHASING_REVIEW', 'APPROVED', 'CONVERTED_TO_PO', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'] as const;
const WAREHOUSE_VISIBLE = ['CONVERTED_TO_PO', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'] as const;

/** Batas data yang boleh dilihat tiap role. Draft milik orang lain tidak pernah terlihat (kecuali ADMIN). */
export function scopeWhere(a: Actor): Prisma.PurchaseRequisitionWhereInput {
  const own = { requestorId: a.id };
  switch (a.role) {
    case 'REQUESTOR': return own;
    case 'ADMIN': return {};
    case 'MANAGEMENT': return { status: { not: 'DRAFT' } };
    case 'DEPARTMENT_HEAD':
      return { OR: [own, { departmentId: a.departmentId ?? '__none__', status: { not: 'DRAFT' } }] };
    case 'PURCHASING': return { OR: [own, { status: { in: [...PURCHASING_VISIBLE] } }] };
    case 'FINANCE_MANAGER':
      return { OR: [own, { requiresFinanceApproval: true, status: { notIn: ['DRAFT', 'SUBMITTED'] } }] };
    case 'WAREHOUSE': return { OR: [own, { status: { in: [...WAREHOUSE_VISIBLE] } }] };
  }
}

type ListQ = z.infer<typeof prListQuery>;
export function listWhere(a: Actor, q: Partial<ListQ>): Prisma.PurchaseRequisitionWhereInput {
  const s = q.search;
  const filters: Prisma.PurchaseRequisitionWhereInput = {
    status: csvFilter(q.status) as any,
    priority: csvFilter(q.priority) as any,
    departmentId: q.departmentId, requestorId: q.requestorId,
    createdAt: q.dateFrom || q.dateTo ? { gte: q.dateFrom, lte: q.dateTo } : undefined,
  };
  const search: Prisma.PurchaseRequisitionWhereInput | undefined = s ? { OR: [
    { prNumber: { contains: s, mode: 'insensitive' } },
    { title: { contains: s, mode: 'insensitive' } },
    { requestor: { name: { contains: s, mode: 'insensitive' } } },
    { items: { some: { itemNameSnapshot: { contains: s, mode: 'insensitive' } } } },
  ] } : undefined;
  return { AND: [scopeWhere(a), filters, ...(search ? [search] : [])] };
}

const SORTABLE = ['createdAt', 'neededDate', 'estimatedTotal', 'prNumber', 'status', 'priority', 'title'];

export async function listPR(a: Actor, q: ListQ) {
  const where = listWhere(a, q);
  const [rows, total] = await prisma.$transaction([
    prisma.purchaseRequisition.findMany({
      where, orderBy: buildOrderBy(q.sortBy, SORTABLE, q.order),
      skip: (q.page - 1) * q.limit, take: q.limit,
      include: {
        requestor: { select: { id: true, name: true } },
        department: { select: { id: true, name: true, code: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.purchaseRequisition.count({ where }),
  ]);
  return { rows, meta: pageMeta(q.page, q.limit, total) };
}

export async function getPR(id: string, a: Actor) {
  const pr = await prisma.purchaseRequisition.findFirst({
    where: { AND: [{ id }, scopeWhere(a)] },
    include: {
      requestor: { select: { id: true, name: true, email: true } },
      department: true,
      items: { include: { unit: true, vendor: { select: { id: true, name: true, code: true } }, item: { select: { id: true, code: true, name: true, preferredVendorId: true } } } },
      approvals: { orderBy: { createdAt: 'asc' }, include: { approver: { select: { id: true, name: true } } } },
      purchaseOrders: { select: { id: true, poNumber: true, status: true, grandTotal: true, vendor: { select: { name: true } } } },
    },
  });
  if (!pr) throw notFound('PR');
  return pr;
}

async function buildItems(tx: Tx, items: PRItemInput[]) {
  const ids = items.map((i) => i.itemId).filter(Boolean) as string[];
  const catalog = ids.length ? await tx.item.findMany({ where: { id: { in: ids } } }) : [];
  const map = new Map(catalog.map((c) => [c.id, c]));
  return items.map((i) => {
    const cat = i.itemId ? map.get(i.itemId) : undefined;
    if (i.itemId && !cat) throw badRequest(`Item katalog ${i.itemId} tidak ditemukan`);
    const unitId = i.unitId ?? cat?.unitId;
    if (!unitId) throw badRequest('Unit wajib diisi untuk item non-katalog');
    const q = new D(i.quantity), price = new D(i.estimatedUnitPrice ?? 0);
    return {
      itemId: i.itemId ?? null, itemNameSnapshot: i.itemNameSnapshot ?? cat!.name,
      specification: i.specification ?? null, quantity: q, unitId,
      estimatedUnitPrice: price, estimatedTotalPrice: q.mul(price).toDecimalPlaces(2),
      reason: i.reason ?? null, attachmentUrl: i.attachmentUrl ?? null,
    };
  });
}
const sumTotal = (rows: { estimatedTotalPrice: Prisma.Decimal }[]) =>
  rows.reduce((s, r) => s.plus(r.estimatedTotalPrice), new D(0));

export function createPR(a: Actor, input: { title: string; description?: string | null; neededDate: Date; priority: any; items: PRItemInput[] }) {
  return withTx(async (tx) => {
    if (!a.departmentId) throw badRequest('Akun Anda belum terdaftar pada departemen');
    const items = await buildItems(tx, input.items);
    const pr = await tx.purchaseRequisition.create({
      data: {
        prNumber: await nextNumber(tx, 'PR'), requestorId: a.id, departmentId: a.departmentId,
        title: input.title, description: input.description, neededDate: input.neededDate,
        priority: input.priority, status: 'DRAFT', estimatedTotal: sumTotal(items),
        items: { create: items },
      },
      include: { items: true },
    });
    await audit(tx, a, { action: 'PR_CREATED', entityType: 'PurchaseRequisition', entityId: pr.id, after: { prNumber: pr.prNumber, status: pr.status, estimatedTotal: pr.estimatedTotal } });
    return pr;
  });
}

export function updatePR(id: string, a: Actor, input: any) {
  return withTx(async (tx) => {
    const pr = await tx.purchaseRequisition.findFirst({ where: { AND: [{ id }, scopeWhere(a)] }, include: { items: true } });
    if (!pr) throw notFound('PR');

    // Tahap review Purchasing: hanya vendor, harga final, catatan
    if (pr.status === 'PENDING_PURCHASING_REVIEW') {
      if (a.role !== 'PURCHASING') throw forbidden('PR sedang direview Purchasing dan tidak dapat diedit');
      if (!input.reviewItems?.length) throw badRequest('Tidak ada perubahan review');
      for (const r of input.reviewItems as any[]) {
        const it = pr.items.find((x) => x.id === r.id);
        if (!it) throw badRequest(`Item ${r.id} bukan bagian dari PR ini`);
        const vendor = await tx.vendor.findFirst({ where: { id: r.vendorId, isActive: true } });
        if (!vendor) throw badRequest('Vendor tidak valid / nonaktif');
        const price = new D(r.finalUnitPrice);
        await tx.purchaseRequisitionItem.update({ where: { id: it.id }, data: {
          vendorId: r.vendorId, finalUnitPrice: price, finalTotalPrice: it.quantity.mul(price).toDecimalPlaces(2), purchasingNote: r.purchasingNote ?? null } });
      }
      const fresh = await tx.purchaseRequisitionItem.findMany({ where: { purchaseRequisitionId: id } });
      const finalTotal = fresh.reduce((s, i) => s.plus(i.finalTotalPrice ?? 0), new D(0));
      await tx.purchaseRequisition.update({ where: { id }, data: { finalTotal } });
      await audit(tx, a, { action: 'PR_REVIEW_UPDATED', entityType: 'PurchaseRequisition', entityId: id, after: { reviewItems: input.reviewItems, finalTotal } });
      return tx.purchaseRequisition.findUniqueOrThrow({ where: { id }, include: { items: true } });
    }

    if (pr.requestorId !== a.id) throw forbidden('Hanya pembuat PR yang dapat mengedit');
    if (pr.status !== 'DRAFT') throw conflict('PR tidak dapat diedit setelah disubmit');

    const data: Prisma.PurchaseRequisitionUncheckedUpdateInput = {
      title: input.title, description: input.description, neededDate: input.neededDate, priority: input.priority,
    };
    if (input.items) {
      const items = await buildItems(tx, input.items);
      await tx.purchaseRequisitionItem.deleteMany({ where: { purchaseRequisitionId: id } });
      await tx.purchaseRequisitionItem.createMany({ data: items.map((i) => ({ ...i, purchaseRequisitionId: id })) });
      data.estimatedTotal = sumTotal(items);
    }
    const updated = await tx.purchaseRequisition.update({ where: { id }, data, include: { items: true } });
    await audit(tx, a, { action: 'PR_UPDATED', entityType: 'PurchaseRequisition', entityId: id,
      before: { title: pr.title, estimatedTotal: pr.estimatedTotal, itemCount: pr.items.length },
      after: { title: updated.title, estimatedTotal: updated.estimatedTotal, itemCount: updated.items.length } });
    return updated;
  });
}

export function deletePR(id: string, a: Actor) {
  return withTx(async (tx) => {
    const pr = await tx.purchaseRequisition.findFirst({ where: { AND: [{ id }, scopeWhere(a)] } });
    if (!pr) throw notFound('PR');
    if (pr.requestorId !== a.id && a.role !== 'ADMIN') throw forbidden('Hanya pembuat PR atau Admin yang dapat menghapus');
    if (pr.status !== 'DRAFT') throw conflict('Hanya PR berstatus DRAFT yang dapat dihapus');
    await tx.purchaseRequisition.delete({ where: { id } });
    await audit(tx, a, { action: 'PR_DELETED', entityType: 'PurchaseRequisition', entityId: id, before: pr });
    return { id };
  });
}

export function submitPR(id: string, a: Actor) {
  return withTx(async (tx, after) => {
    const pr = await tx.purchaseRequisition.findFirst({
      where: { id, requestorId: a.id },
      include: { items: { include: { item: { include: { category: true } } } } },
    });
    if (!pr) throw notFound('PR');
    if (pr.status !== 'DRAFT') throw conflict('Hanya PR berstatus DRAFT yang dapat disubmit');
    if (!pr.items.length) throw badRequest('PR minimal memiliki 1 item');
    if (pr.items.some((i) => i.quantity.lte(0))) throw badRequest('Quantity setiap item harus lebih dari 0');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    if (pr.neededDate < today) throw badRequest('Tanggal kebutuhan tidak boleh di masa lalu');

    const total = pr.items.reduce((s, i) => s.plus(i.quantity.mul(i.estimatedUnitPrice)), new D(0)).toDecimalPlaces(2);
    const limit = await getSetting<number>(tx, SETTINGS.approvalLimit, 5_000_000);
    const requiresFinance = total.gt(limit) || pr.items.some((i) => i.item?.category.requiresFinanceApproval);

    await tx.purchaseRequisition.update({ where: { id }, data: {
      estimatedTotal: total, requiresFinanceApproval: requiresFinance, submittedAt: new Date() } });
    return startFlow(tx, after, a, id, requiresFinance);
  });
}

export function cancelPR(id: string, a: Actor, reason?: string) {
  return withTx(async (tx) => {
    const pr = await tx.purchaseRequisition.findUnique({ where: { id } });
    if (!pr) throw notFound('PR');
    if (pr.requestorId !== a.id && a.role !== 'ADMIN') throw forbidden('Hanya requestor atau Admin yang dapat membatalkan PR');
    if (['CONVERTED_TO_PO', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'].includes(pr.status))
      throw conflict('PR yang sudah dikonversi ke PO / diterima tidak dapat dibatalkan');
    return transitionPR(tx, a, { id, to: 'CANCELLED', action: 'PR_CANCELLED', note: reason,
      data: { currentApproverId: null, currentLevel: null } });
  });
}
