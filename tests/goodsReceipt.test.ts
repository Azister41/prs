import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { prisma } from '@/lib/prisma';
import { applyMovement } from '@/server/services/stockService';
import { getPR, issuedPOs, receive, resetDb, tokens, Tokens } from './helpers';

const LINE = [{ code: 'ITM-0001', qty: 10, price: 100_000, vendor: 'VND-001' }];
const stockOf = async (code: string) => {
  const item = await prisma.item.findUniqueOrThrow({ where: { code } });
  const s = await prisma.stock.findFirst({ where: { itemId: item.id } });
  return Number(s?.quantity ?? 0);
};

describe('Goods Receipt & Stock', () => {
  let t: Tokens;
  beforeAll(async () => { t = await tokens(); });
  beforeEach(resetDb);

  it('goods receipt menambah stok sesuai quantity accepted', async () => {
    const { pos } = await issuedPOs(t, LINE);
    const r = await receive(t, pos[0].id, { received: 10, accepted: 8, rejected: 2 });
    expect(r.status).toBe(200);
    expect(r.json.data.status).toBe('COMPLETED');
    expect(await stockOf('ITM-0001')).toBe(8);
  });

  it('seluruh item diterima → PO dan PR menjadi RECEIVED', async () => {
    const { prId, pos } = await issuedPOs(t, LINE);
    await receive(t, pos[0].id, { received: 10, accepted: 10 });
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: pos[0].id } })).status).toBe('RECEIVED');
    expect((await getPR(t.adm, prId)).status).toBe('RECEIVED');
  });

  it('sebagian diterima → PARTIALLY_RECEIVED, lalu RECEIVED setelah sisa datang', async () => {
    const { prId, pos } = await issuedPOs(t, LINE);
    await receive(t, pos[0].id, { received: 4, accepted: 4 });
    expect((await getPR(t.adm, prId)).status).toBe('PARTIALLY_RECEIVED');
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: pos[0].id } })).status).toBe('PARTIALLY_RECEIVED');
    await receive(t, pos[0].id, { received: 6, accepted: 6 });
    expect((await getPR(t.adm, prId)).status).toBe('RECEIVED');
    expect(await stockOf('ITM-0001')).toBe(10);
  });

  it('barang reject belum memenuhi order: PR tetap PARTIALLY_RECEIVED', async () => {
    const { prId, pos } = await issuedPOs(t, LINE);
    await receive(t, pos[0].id, { received: 10, accepted: 8, rejected: 2 });
    expect((await getPR(t.adm, prId)).status).toBe('PARTIALLY_RECEIVED');
    await receive(t, pos[0].id, { received: 2, accepted: 2 }); // penggantian dari vendor
    expect((await getPR(t.adm, prId)).status).toBe('RECEIVED');
  });

  it('tidak dapat menerima quantity lebih besar dari ordered quantity', async () => {
    const { pos } = await issuedPOs(t, LINE);
    expect((await receive(t, pos[0].id, { received: 11, accepted: 11 })).status).toBe(422);
    await receive(t, pos[0].id, { received: 8, accepted: 8 });
    expect((await receive(t, pos[0].id, { received: 3, accepted: 3 })).status).toBe(422); // sisa hanya 2
    expect(await stockOf('ITM-0001')).toBe(8);
  });

  it('GR ditolak jika PO belum diterbitkan', async () => {
    const { approvedPR } = await import('./helpers');
    const { api, call } = await import('./helpers');
    const id = await approvedPR(t, LINE);
    const po = (await call(api.prConvert.POST, { method: 'POST', token: t.pur, params: { id }, body: {} })).json.data[0]; // masih DRAFT
    expect((await receive(t, po.id, { received: 1, accepted: 1 })).status).toBe(409);
  });

  it('StockMovement tercatat; stockBefore dan stockAfter konsisten', async () => {
    const { pos } = await issuedPOs(t, LINE);
    const first = await receive(t, pos[0].id, { received: 4, accepted: 4 });
    await receive(t, pos[0].id, { received: 3, accepted: 3 });
    const item = await prisma.item.findUniqueOrThrow({ where: { code: 'ITM-0001' } });
    const moves = await prisma.stockMovement.findMany({ where: { itemId: item.id }, orderBy: { createdAt: 'asc' } });
    expect(moves).toHaveLength(2);
    expect(moves[0]).toMatchObject({ movementType: 'IN', referenceType: 'GOODS_RECEIPT', referenceId: first.json.data.id });
    expect([Number(moves[0].stockBefore), Number(moves[0].stockAfter)]).toEqual([0, 4]);
    expect([Number(moves[1].stockBefore), Number(moves[1].stockAfter)]).toEqual([4, 7]);
    for (const m of moves) expect(Number(m.stockAfter) - Number(m.stockBefore)).toBe(Number(m.quantity));
  });

  it('stok tidak boleh negatif', async () => {
    const { pos } = await issuedPOs(t, LINE);
    await receive(t, pos[0].id, { received: 5, accepted: 5 });
    const item = await prisma.item.findUniqueOrThrow({ where: { code: 'ITM-0001' } });
    const wh = await prisma.warehouse.findUniqueOrThrow({ where: { code: 'WH-MAIN' } });
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'gudang@prs.local' } });
    const out = (q: number) => prisma.$transaction((tx) =>
      applyMovement(tx, { itemId: item.id, warehouseId: wh.id, type: 'OUT', quantity: q, createdBy: user.id }));

    await expect(out(6)).rejects.toMatchObject({ status: 409 });
    expect(await stockOf('ITM-0001')).toBe(5); // tidak berubah
    await out(5);
    expect(await stockOf('ITM-0001')).toBe(0);
  });
});
