import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { Actor } from '@/lib/types';
import { badRequest, conflict, notFound } from '@/lib/errors';
import { buildOrderBy, csvFilter, pageMeta } from '@/lib/pagination';
import { withTx } from '../tx';
import { audit } from './auditService';
import { nextNumber } from './numberService';
import { applyMovement } from './stockService';
import { notify, usersByRole } from './notificationService';
import { transitionPR } from './prStateMachine';

const D = Prisma.Decimal;
type PoItemLite = { id: string; itemNameSnapshot: string; orderedQuantity: Prisma.Decimal; receivedQuantity: Prisma.Decimal; rejectedQuantity: Prisma.Decimal };
type GrItemLite = { purchaseOrderItemId: string; receivedQuantity: Prisma.Decimal | number };

/**
 * Sisa yang boleh diterima = ordered − accepted_sejauh_ini, dengan accepted = received − rejected.
 * (barang reject tidak mengurangi kewajiban vendor, sehingga bisa diganti pada pengiriman berikutnya)
 */
function assertWithinRemaining(poItems: PoItemLite[], grItems: GrItemLite[]) {
  const incoming = new Map<string, Prisma.Decimal>();
  for (const g of grItems)
    incoming.set(g.purchaseOrderItemId, (incoming.get(g.purchaseOrderItemId) ?? new D(0)).plus(g.receivedQuantity));
  for (const [poItemId, qty] of incoming) {
    const pi = poItems.find((x) => x.id === poItemId);
    if (!pi) throw badRequest('Item goods receipt bukan bagian dari PO ini');
    const remaining = pi.orderedQuantity.minus(pi.receivedQuantity.minus(pi.rejectedQuantity));
    if (qty.gt(remaining))
      throw badRequest(`Quantity diterima melebihi sisa order untuk "${pi.itemNameSnapshot}" (sisa ${remaining})`);
  }
}

export function createGR(a: Actor, input: any) {
  return withTx(async (tx) => {
    const po = await tx.purchaseOrder.findUnique({ where: { id: input.purchaseOrderId }, include: { items: true } });
    if (!po) throw notFound('PO');
    if (!['ISSUED', 'PARTIALLY_RECEIVED'].includes(po.status)) throw conflict('PO belum diterbitkan atau sudah selesai diterima');
    assertWithinRemaining(po.items, input.items);
    const wh = await tx.warehouse.findFirst({ where: { id: input.warehouseId, isActive: true } });
    if (!wh) throw badRequest('Gudang tidak valid / nonaktif');

    const gr = await tx.goodsReceipt.create({
      data: {
        grNumber: await nextNumber(tx, 'GR'), purchaseOrderId: po.id, receivedBy: a.id, warehouseId: wh.id,
        receivedDate: input.receivedDate ?? new Date(), supplierDeliveryNoteNumber: input.supplierDeliveryNoteNumber,
        notes: input.notes, status: 'DRAFT',
        items: { create: input.items.map((i: any) => ({
          purchaseOrderItemId: i.purchaseOrderItemId, receivedQuantity: i.receivedQuantity,
          acceptedQuantity: i.acceptedQuantity, rejectedQuantity: i.rejectedQuantity ?? 0,
          batchNumber: i.batchNumber, expiryDate: i.expiryDate, notes: i.notes })) },
      },
      include: { items: true },
    });
    await audit(tx, a, { action: 'GR_CREATED', entityType: 'GoodsReceipt', entityId: gr.id, after: { grNumber: gr.grNumber, poNumber: po.poNumber } });
    return gr;
  });
}

export function completeGR(id: string, a: Actor) {
  return withTx(async (tx, after) => {
    const gr = await tx.goodsReceipt.findUnique({ where: { id }, include: { items: true } });
    if (!gr) throw notFound('Goods receipt');
    if (gr.status !== 'DRAFT') throw conflict('Goods receipt sudah diselesaikan / dibatalkan');

    // kunci seluruh baris PO item agar dua GR paralel tidak melewati batas order
    await tx.$queryRaw`SELECT id FROM "PurchaseOrderItem" WHERE "purchaseOrderId" = ${gr.purchaseOrderId} FOR UPDATE`;
    const po = await tx.purchaseOrder.findUniqueOrThrow({
      where: { id: gr.purchaseOrderId }, include: { items: { include: { purchaseRequisitionItem: true } } } });
    if (!['ISSUED', 'PARTIALLY_RECEIVED'].includes(po.status)) throw conflict('Status PO tidak lagi menerima barang');
    assertWithinRemaining(po.items, gr.items);

    const claimed = await tx.goodsReceipt.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'COMPLETED' } });
    if (claimed.count !== 1) throw conflict('Goods receipt sudah diproses oleh pihak lain');

    for (const gi of gr.items) {
      await tx.purchaseOrderItem.update({ where: { id: gi.purchaseOrderItemId }, data: {
        receivedQuantity: { increment: gi.receivedQuantity }, rejectedQuantity: { increment: gi.rejectedQuantity } } });
      const catalogId = po.items.find((p) => p.id === gi.purchaseOrderItemId)!.purchaseRequisitionItem.itemId;
      if (catalogId && gi.acceptedQuantity.gt(0))
        await applyMovement(tx, { itemId: catalogId, warehouseId: gr.warehouseId, type: 'IN', quantity: gi.acceptedQuantity,
          referenceType: 'GOODS_RECEIPT', referenceId: gr.id, createdBy: a.id });
    }

    // status PO
    const fresh = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id } });
    const poFull = fresh.every((i) => i.receivedQuantity.minus(i.rejectedQuantity).gte(i.orderedQuantity));
    const poStatus = poFull ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
    await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: poStatus } });
    await audit(tx, a, { action: 'PO_RECEIPT_POSTED', entityType: 'PurchaseOrder', entityId: po.id,
      before: { status: po.status }, after: { status: poStatus, grNumber: gr.grNumber } });

    // status PR
    const pr = await tx.purchaseRequisition.findUniqueOrThrow({
      where: { id: po.purchaseRequisitionId },
      include: { purchaseOrders: { select: { status: true } },
        items: { include: { poItems: { include: { purchaseOrder: { select: { status: true } } } } } } } });
    const covered = pr.items.every((i) => i.poItems.some((p) => p.purchaseOrder.status !== 'CANCELLED'));
    const active = pr.purchaseOrders.filter((p) => p.status !== 'CANCELLED');
    const target = covered && active.every((p) => p.status === 'RECEIVED') ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
    if (pr.status !== target)
      await transitionPR(tx, a, { id: pr.id, to: target, action: target === 'RECEIVED' ? 'PR_RECEIVED' : 'PR_PARTIALLY_RECEIVED', note: gr.id });

    const recipients = [pr.requestorId, ...(await usersByRole(tx, 'PURCHASING'))];
    await notify(tx, after, [...new Set(recipients)].map((userId) => ({
      userId, type: 'GOODS_RECEIVED' as const, entityType: 'PurchaseRequisition', entityId: pr.id,
      title: 'Barang diterima', message: `Barang untuk PR ${pr.prNumber} telah diterima gudang (${gr.id.slice(-6)}). Status PR: ${target}` })));

    await audit(tx, a, { action: 'GR_COMPLETED', entityType: 'GoodsReceipt', entityId: id, before: { status: 'DRAFT' }, after: { status: 'COMPLETED' } });
    return tx.goodsReceipt.findUniqueOrThrow({ where: { id }, include: { items: true } });
  });
}

export async function listGR(q: any) {
  const where: Prisma.GoodsReceiptWhereInput = {
    status: csvFilter(q.status) as any, purchaseOrderId: q.purchaseOrderId, warehouseId: q.warehouseId,
    ...(q.search ? { OR: [
      { grNumber: { contains: q.search, mode: 'insensitive' } },
      { purchaseOrder: { poNumber: { contains: q.search, mode: 'insensitive' } } },
      { supplierDeliveryNoteNumber: { contains: q.search, mode: 'insensitive' } } ] } : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.goodsReceipt.findMany({ where, orderBy: buildOrderBy(q.sortBy, ['createdAt', 'receivedDate', 'grNumber', 'status'], q.order),
      skip: (q.page - 1) * q.limit, take: q.limit,
      include: { purchaseOrder: { select: { id: true, poNumber: true } }, warehouse: { select: { id: true, name: true } }, receiver: { select: { id: true, name: true } } } }),
    prisma.goodsReceipt.count({ where }),
  ]);
  return { rows, meta: pageMeta(q.page, q.limit, total) };
}

export async function getGR(id: string) {
  const gr = await prisma.goodsReceipt.findUnique({ where: { id }, include: {
    purchaseOrder: { select: { id: true, poNumber: true, vendor: { select: { name: true } } } },
    warehouse: true, receiver: { select: { id: true, name: true } },
    items: { include: { purchaseOrderItem: { select: { itemNameSnapshot: true, orderedQuantity: true, unit: true } } } } } });
  if (!gr) throw notFound('Goods receipt');
  return gr;
}
