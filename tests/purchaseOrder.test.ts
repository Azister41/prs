import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { prisma } from '@/lib/prisma';
import { nextNumber } from '@/server/services/numberService';
import { api, call, approvedPR, getPR, resetDb, tokens, Tokens } from './helpers';

const convert = (t: Tokens, id: string, token = t.pur) =>
  call(api.prConvert.POST, { method: 'POST', token, params: { id }, body: {} });

describe('Purchase Order', () => {
  let t: Tokens;
  beforeAll(async () => { t = await tokens(); });
  beforeEach(resetDb);

  it('purchasing dapat membuat PO dari PR approved', async () => {
    const id = await approvedPR(t, [{ code: 'ITM-0001', qty: 10, price: 100_000, vendor: 'VND-001' }]);
    const r = await convert(t, id);
    expect(r.status).toBe(201);
    expect(r.json.data).toHaveLength(1);
    const po = r.json.data[0];
    expect(po.status).toBe('DRAFT');
    expect(po.poNumber).toMatch(/^PO-\d{6}-0001$/);
    expect(Number(po.subtotal)).toBe(1_000_000);
    expect(Number(po.taxAmount)).toBe(110_000); // PPN 11%
    expect(Number(po.grandTotal)).toBe(1_110_000);
    expect((await getPR(t.adm, id)).status).toBe('CONVERTED_TO_PO');
  });

  it('PR dengan dua vendor menghasilkan dua PO', async () => {
    const id = await approvedPR(t, [
      { code: 'ITM-0001', qty: 5, price: 100_000, vendor: 'VND-001' },
      { code: 'ITM-0003', qty: 20, price: 50_000, vendor: 'VND-002' },
    ]);
    const r = await convert(t, id);
    expect(r.status).toBe(201);
    expect(r.json.data).toHaveLength(2);
    expect(new Set(r.json.data.map((p: any) => p.vendorId)).size).toBe(2);
    expect(await prisma.purchaseOrderItem.count({ where: { purchaseOrder: { purchaseRequisitionId: id } } })).toBe(2);
  });

  it('PR yang sudah menjadi PO tidak dapat dikonversi dua kali', async () => {
    const id = await approvedPR(t, [{ code: 'ITM-0001', qty: 1, price: 100_000 }]);
    await convert(t, id);
    expect((await convert(t, id)).status).toBe(409);
  });

  it('hanya PURCHASING yang dapat convert ke PO', async () => {
    const id = await approvedPR(t, [{ code: 'ITM-0001', qty: 1, price: 100_000 }]);
    expect((await convert(t, id, t.req)).status).toBe(403);
    expect((await convert(t, id, t.gdg)).status).toBe(403);
  });

  it('nomor PO unik, berurutan, dan aman pada pembuatan paralel', async () => {
    const a = await approvedPR(t, [{ code: 'ITM-0001', qty: 1, price: 100_000 }]);
    const b = await approvedPR(t, [{ code: 'ITM-0002', qty: 1, price: 100_000 }]);
    const pos = [...(await convert(t, a)).json.data, ...(await convert(t, b)).json.data];
    const numbers = pos.map((p: any) => p.poNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers).toEqual([...numbers].sort());

    const parallel = await Promise.all(Array.from({ length: 8 }, () => prisma.$transaction((tx) => nextNumber(tx, 'GR'))));
    expect(new Set(parallel).size).toBe(8);
  });

  it('PO dibatalkan → PR kembali APPROVED dan dapat dibuatkan PO baru', async () => {
    const id = await approvedPR(t, [{ code: 'ITM-0001', qty: 1, price: 100_000 }]);
    const po = (await convert(t, id)).json.data[0];
    const cancel = await call((await import('@/app/api/purchase-orders/[id]/cancel/route')).POST, { method: 'POST', token: t.pur, params: { id: po.id }, body: {} });
    expect(cancel.json.data.status).toBe('CANCELLED');
    expect((await getPR(t.adm, id)).status).toBe('APPROVED');
    expect((await convert(t, id)).status).toBe(201);
  });
});
