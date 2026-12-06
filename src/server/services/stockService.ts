import { Prisma, MovementType } from '@prisma/client';
import type { Tx } from '@/lib/prisma';
import { conflict, badRequest } from '@/lib/errors';

const D = Prisma.Decimal;

/**
 * Satu-satunya pintu perubahan stok. Row Stock dikunci (FOR UPDATE) agar stockBefore/After konsisten.
 * IN/TRANSFER_IN menambah, OUT/TRANSFER_OUT mengurangi (quantity positif), ADJUSTMENT quantity bertanda.
 */
export async function applyMovement(tx: Tx, p: {
  itemId: string; warehouseId: string; type: MovementType;
  quantity: Prisma.Decimal | number | string;
  referenceType?: string; referenceId?: string; createdBy: string;
}) {
  const qty = new D(p.quantity);
  if (p.type !== 'ADJUSTMENT' && qty.lte(0)) throw badRequest('Quantity mutasi stok harus > 0');
  if (qty.isZero()) throw badRequest('Quantity mutasi stok tidak boleh 0');

  await tx.stock.upsert({
    where: { itemId_warehouseId: { itemId: p.itemId, warehouseId: p.warehouseId } },
    create: { itemId: p.itemId, warehouseId: p.warehouseId, quantity: 0 },
    update: {},
  });
  const rows = await tx.$queryRaw<{ quantity: Prisma.Decimal }[]>`
    SELECT quantity FROM "Stock"
    WHERE "itemId" = ${p.itemId} AND "warehouseId" = ${p.warehouseId} FOR UPDATE`;
  const before = new D(String(rows[0].quantity));

  const delta = p.type === 'OUT' || p.type === 'TRANSFER_OUT' ? qty.neg() : qty;
  const after = before.plus(delta);
  if (after.lt(0)) throw conflict('Stok tidak mencukupi: stok tidak boleh negatif');

  await tx.stock.update({
    where: { itemId_warehouseId: { itemId: p.itemId, warehouseId: p.warehouseId } },
    data: { quantity: after },
  });
  return tx.stockMovement.create({
    data: {
      itemId: p.itemId, warehouseId: p.warehouseId, movementType: p.type, quantity: qty,
      referenceType: p.referenceType, referenceId: p.referenceId,
      stockBefore: before, stockAfter: after, createdBy: p.createdBy,
    },
  });
}
