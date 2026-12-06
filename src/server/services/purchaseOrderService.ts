import { Prisma } from '@prisma/client';
import { prisma, Tx } from '@/lib/prisma';
import type { Actor } from '@/lib/types';
import { badRequest, conflict, notFound } from '@/lib/errors';
import { buildOrderBy, csvFilter, pageMeta } from '@/lib/pagination';
import { withTx } from '../tx';
import { getSetting, SETTINGS } from '../settings';
import { audit } from './auditService';
import { nextNumber } from './numberService';
import { notify, departmentHeadId } from './notificationService';
import { transitionPR } from './prStateMachine';

const D = Prisma.Decimal;

export function poScope(a: Actor): Prisma.PurchaseOrderWhereInput {
  if (a.role === 'REQUESTOR') return { purchaseRequisition: { requestorId: a.id } };
  if (a.role === 'DEPARTMENT_HEAD') return { purchaseRequisition: { departmentId: a.departmentId ?? '__none__' } };
  return {};
}

const poInclude = {
  vendor: { select: { id: true, code: true, name: true } },
  purchaseRequisition: { select: { id: true, prNumber: true, title: true, requestorId: true, departmentId: true } },
  items: { include: { unit: true } },
} satisfies Prisma.PurchaseOrderInclude;

export async function listPO(a: Actor, q: any) {
  const where: Prisma.PurchaseOrderWhereInput = { AND: [
    poScope(a),
    { status: csvFilter(q.status) as any, vendorId: q.vendorId, purchaseRequisitionId: q.purchaseRequisitionId,
      orderDate: q.dateFrom || q.dateTo ? { gte: q.dateFrom, lte: q.dateTo } : undefined },
    ...(q.search ? [{ OR: [
      { poNumber: { contains: q.search, mode: 'insensitive' as const } },
      { vendor: { name: { contains: q.search, mode: 'insensitive' as const } } },
      { purchaseRequisition: { prNumber: { contains: q.search, mode: 'insensitive' as const } } },
    ] }] : []),
  ] };
  const [rows, total] = await prisma.$transaction([
    prisma.purchaseOrder.findMany({ where, orderBy: buildOrderBy(q.sortBy, ['createdAt', 'orderDate', 'grandTotal', 'poNumber', 'status'], q.order),
      skip: (q.page - 1) * q.limit, take: q.limit,
      include: { vendor: { select: { id: true, name: true } }, purchaseRequisition: { select: { id: true, prNumber: true } } } }),
    prisma.purchaseOrder.count({ where }),
  ]);
  return { rows, meta: pageMeta(q.page, q.limit, total) };
}

export async function getPO(id: string, a: Actor) {
  const po = await prisma.purchaseOrder.findFirst({ where: { AND: [{ id }, poScope(a)] },
    include: { ...poInclude, goodsReceipts: { select: { id: true, grNumber: true, status: true, receivedDate: true } } } });
  if (!po) throw notFound('PO');
  return po;
}

function totals(subtotal: Prisma.Decimal, discount: Prisma.Decimal, taxPercent: number) {
  const base = subtotal.minus(discount);
  if (base.lt(0)) throw badRequest('Diskon melebihi subtotal');
  const tax = base.mul(taxPercent).div(100).toDecimalPlaces(2);
  return { subtotal, discountAmount: discount, taxAmount: tax, grandTotal: base.plus(tax) };
}

/** Item PR yang belum tercakup PO aktif dikelompokkan per vendor → satu PO per vendor. */
export function createFromPR(a: Actor, input: {
  purchaseRequisitionId: string; vendorId?: string; expectedDeliveryDate?: Date;
  taxPercent?: number; discountAmount?: number; notes?: string | null;
}) {
  return withTx(async (tx, after) => {
    const pr = await tx.purchaseRequisition.findUnique({
      where: { id: input.purchaseRequisitionId },
      include: { items: { include: { poItems: { include: { purchaseOrder: { select: { status: true } } } } } } },
    });
    if (!pr) throw notFound('PR');
    if (!['APPROVED', 'PARTIALLY_RECEIVED'].includes(pr.status)) throw conflict('PR harus berstatus APPROVED untuk dibuatkan PO');

    const open = pr.items.filter((i) => !i.poItems.some((p) => p.purchaseOrder.status !== 'CANCELLED'));
    if (!open.length) throw conflict('Semua item PR sudah memiliki PO');
    if (open.some((i) => !i.vendorId || !i.finalUnitPrice || !i.finalTotalPrice))
      throw badRequest('Ada item tanpa vendor / harga final');

    const groups = new Map<string, typeof open>();
    for (const i of open) groups.set(i.vendorId!, [...(groups.get(i.vendorId!) ?? []), i]);
    if (input.vendorId && !groups.has(input.vendorId)) throw badRequest('Vendor tidak memiliki item terbuka pada PR ini');
    const targets = input.vendorId ? [input.vendorId] : [...groups.keys()];
    const taxPercent = input.taxPercent ?? (await getSetting<number>(tx, SETTINGS.taxPercent, 11));

    const created = [];
    for (const vendorId of targets) {
      const items = groups.get(vendorId)!;
      const subtotal = items.reduce((s, i) => s.plus(i.finalTotalPrice!), new D(0));
      const discount = new D(input.discountAmount ?? 0);
      const po = await tx.purchaseOrder.create({
        data: {
          poNumber: await nextNumber(tx, 'PO'), purchaseRequisitionId: pr.id, vendorId, createdBy: a.id,
          expectedDeliveryDate: input.expectedDeliveryDate ?? pr.neededDate, notes: input.notes, status: 'DRAFT',
          ...totals(subtotal, targets.length === 1 ? discount : new D(0), taxPercent),
          items: { create: items.map((i) => ({
            purchaseRequisitionItemId: i.id, itemNameSnapshot: i.itemNameSnapshot, specification: i.specification,
            orderedQuantity: i.quantity, unitId: i.unitId, unitPrice: i.finalUnitPrice!, totalPrice: i.finalTotalPrice!,
          })) },
        },
        include: { items: true },
      });
      await audit(tx, a, { action: 'PO_CREATED', entityType: 'PurchaseOrder', entityId: po.id,
        after: { poNumber: po.poNumber, vendorId, prNumber: pr.prNumber, grandTotal: po.grandTotal } });
      created.push(po);
    }

    const stillOpen = open.filter((i) => !targets.includes(i.vendorId!));
    if (!stillOpen.length && pr.status === 'APPROVED')
      await transitionPR(tx, a, { id: pr.id, to: 'CONVERTED_TO_PO', action: 'PR_CONVERTED_TO_PO',
        note: created.map((p) => p.poNumber).join(', ') });

    const head = await departmentHeadId(tx, pr.departmentId);
    const label = created.map((p) => p.poNumber).join(', ');
    await notify(tx, after, [pr.requestorId, head].filter((x): x is string => !!x).map((userId) => ({
      userId, type: 'PR_CONVERTED_TO_PO' as const, entityType: 'PurchaseRequisition', entityId: pr.id,
      title: 'PR dikonversi menjadi PO', message: `PR ${pr.prNumber} telah dibuatkan PO: ${label}` })));
    return created;
  });
}

export function updatePO(id: string, a: Actor, input: any) {
  return withTx(async (tx) => {
    const po = await tx.purchaseOrder.findUnique({ where: { id } });
    if (!po) throw notFound('PO');
    if (po.status !== 'DRAFT') throw conflict('PO hanya dapat diedit saat berstatus DRAFT');
    const discount = new D(input.discountAmount ?? po.discountAmount);
    const taxPercent = input.taxPercent ?? (po.subtotal.minus(po.discountAmount).isZero() ? 0 :
      po.taxAmount.div(po.subtotal.minus(po.discountAmount)).mul(100).toNumber());
    const updated = await tx.purchaseOrder.update({ where: { id }, data: {
      expectedDeliveryDate: input.expectedDeliveryDate, notes: input.notes, attachmentUrl: input.attachmentUrl,
      ...totals(po.subtotal, discount, taxPercent) } });
    await audit(tx, a, { action: 'PO_UPDATED', entityType: 'PurchaseOrder', entityId: id,
      before: { grandTotal: po.grandTotal, notes: po.notes }, after: { grandTotal: updated.grandTotal, notes: updated.notes } });
    return updated;
  });
}

export function issuePO(id: string, a: Actor) {
  return withTx(async (tx) => {
    const { count } = await tx.purchaseOrder.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'ISSUED', orderDate: new Date() } });
    if (count !== 1) throw conflict('Hanya PO berstatus DRAFT yang dapat diterbitkan');
    await audit(tx, a, { action: 'PO_ISSUED', entityType: 'PurchaseOrder', entityId: id, before: { status: 'DRAFT' }, after: { status: 'ISSUED' } });
    return tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
  });
}

export function cancelPO(id: string, a: Actor, reason?: string) {
  return withTx(async (tx) => {
    const po = await tx.purchaseOrder.findUnique({ where: { id }, include: { items: true } });
    if (!po) throw notFound('PO');
    if (!['DRAFT', 'ISSUED'].includes(po.status)) throw conflict('PO tidak dapat dibatalkan pada status ini');
    if (po.items.some((i) => i.receivedQuantity.gt(0))) throw conflict('PO sudah memiliki penerimaan barang');
    const { count } = await tx.purchaseOrder.updateMany({ where: { id, status: po.status }, data: { status: 'CANCELLED' } });
    if (count !== 1) throw conflict('Status PO berubah, muat ulang');
    await audit(tx, a, { action: 'PO_CANCELLED', entityType: 'PurchaseOrder', entityId: id, before: { status: po.status }, after: { status: 'CANCELLED', reason } });

    // item PR kembali "terbuka"; PR yang sudah CONVERTED_TO_PO kembali APPROVED
    const pr = await tx.purchaseRequisition.findUniqueOrThrow({ where: { id: po.purchaseRequisitionId } });
    if (pr.status === 'CONVERTED_TO_PO')
      await transitionPR(tx, a, { id: pr.id, to: 'APPROVED', action: 'PR_REVERTED_PO_CANCELLED', note: po.poNumber });
    return tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
  });
}
