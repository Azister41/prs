import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { prisma } from '@/lib/prisma';
import { api, call, createPR, submit, approve, reject, getPR, resetDb, tokens, Tokens } from './helpers';

const LOW = [{ code: 'ITM-0001', qty: 10, price: 100_000 }];   // Rp 1 jt  (<= limit 5 jt)
const HIGH = [{ code: 'ITM-0001', qty: 10, price: 600_000 }];  // Rp 6 jt  (> limit)

describe('Purchase Requisition', () => {
  let t: Tokens;
  beforeAll(async () => { t = await tokens(); });
  beforeEach(resetDb);

  it('requestor dapat membuat PR draft dengan nomor PR-YYYYMM-0001', async () => {
    const r = await createPR(t.req, LOW);
    expect(r.status).toBe(201);
    expect(r.json.data.status).toBe('DRAFT');
    expect(r.json.data.prNumber).toMatch(/^PR-\d{6}-0001$/);
    expect(Number(r.json.data.estimatedTotal)).toBe(1_000_000);
  });

  it('PR tanpa item tidak dapat disubmit', async () => {
    const created = await call(api.prList.POST, { method: 'POST', token: t.req, body: { title: 'Kosong', neededDate: new Date(Date.now() + 864e5).toISOString(), items: [] } });
    const r = await submit(t.req, created.json.data.id);
    expect(r.status).toBe(422);
  });

  it('PR dengan tanggal kebutuhan di masa lalu tidak dapat disubmit', async () => {
    const created = await createPR(t.req, LOW, { neededDate: new Date(Date.now() - 3 * 864e5).toISOString() });
    expect((await submit(t.req, created.json.data.id)).status).toBe(422);
  });

  it('PR dapat disubmit → PENDING_DEPARTMENT_APPROVAL dan kepala dept mendapat notifikasi', async () => {
    const id = (await createPR(t.req, LOW)).json.data.id;
    const r = await submit(t.req, id);
    expect(r.status).toBe(200);
    expect(r.json.data.status).toBe('PENDING_DEPARTMENT_APPROVAL');
    const head = await prisma.user.findUniqueOrThrow({ where: { email: 'kadep.produksi@prs.local' } });
    const n = await prisma.notification.findMany({ where: { userId: head.id, entityId: id, type: 'PR_SUBMITTED' } });
    expect(n).toHaveLength(1);
    expect(n[0].isRead).toBe(false);
  });

  it('hanya kepala departemen yang sesuai yang dapat approve', async () => {
    const id = (await createPR(t.req, LOW)).json.data.id;
    await submit(t.req, id);
    expect((await approve(t.kadepMtn, id)).status).toBe(403); // kepala dept lain
    expect((await approve(t.req, id)).status).toBe(403);      // requestor
    expect((await approve(t.kadep, id)).status).toBe(200);
  });

  it('nilai di atas limit masuk ke Finance approval', async () => {
    const id = (await createPR(t.req, HIGH)).json.data.id;
    await submit(t.req, id);
    const r = await approve(t.kadep, id);
    expect(r.json.data.status).toBe('PENDING_FINANCE_APPROVAL');
    expect((await approve(t.pur, id)).status).toBe(403); // purchasing tidak boleh melompati finance
    expect((await approve(t.fin, id)).json.data.status).toBe('PENDING_PURCHASING_REVIEW');
  });

  it('nilai di bawah limit langsung masuk Purchasing review', async () => {
    const id = (await createPR(t.req, LOW)).json.data.id;
    await submit(t.req, id);
    const r = await approve(t.kadep, id);
    expect(r.json.data.status).toBe('PENDING_PURCHASING_REVIEW');
  });

  it('purchasing tidak dapat approve bila vendor/harga final belum diisi', async () => {
    const id = (await createPR(t.req, LOW)).json.data.id;
    await submit(t.req, id);
    await approve(t.kadep, id);
    expect((await approve(t.pur, id)).status).toBe(422);
  });

  it('PR dapat ditolak dengan alasan; tanpa alasan ditolak validasi', async () => {
    const id = (await createPR(t.req, LOW)).json.data.id;
    await submit(t.req, id);
    expect((await reject(t.kadep, id, {})).status).toBe(422);
    const r = await reject(t.kadep, id, { note: 'Anggaran belum tersedia' });
    expect(r.status).toBe(200);
    expect(r.json.data.status).toBe('REJECTED');
    expect(r.json.data.rejectionReason).toBe('Anggaran belum tersedia');
    const requestor = await prisma.user.findUniqueOrThrow({ where: { email: 'requestor.produksi@prs.local' } });
    expect(await prisma.notification.count({ where: { userId: requestor.id, type: 'PR_REJECTED' } })).toBe(1);
  });

  it('PR tidak dapat diedit setelah submit', async () => {
    const id = (await createPR(t.req, LOW)).json.data.id;
    expect((await call(api.prId.PATCH, { method: 'PATCH', token: t.req, params: { id }, body: { title: 'Ubah' } })).status).toBe(200); // masih draft
    await submit(t.req, id);
    const r = await call(api.prId.PATCH, { method: 'PATCH', token: t.req, params: { id }, body: { title: 'Ubah lagi' } });
    expect(r.status).toBe(409);
    expect((await call(api.prId.DELETE, { method: 'DELETE', token: t.req, params: { id } })).status).toBe(409);
  });

  it('requestor hanya dapat melihat PR miliknya', async () => {
    const id = (await createPR(t.req, LOW)).json.data.id;
    expect((await call(api.prId.GET, { token: t.reqMtn, params: { id } })).status).toBe(404);
    expect((await call(api.prId.GET, { token: t.req, params: { id } })).status).toBe(200);
    const list = await call(api.prList.GET, { token: t.reqMtn, url: '/api/purchase-requisitions' });
    expect(list.json.meta.total).toBe(0);
  });

  it('PR yang sudah disetujui seluruhnya berstatus APPROVED setelah purchasing review', async () => {
    const { approvedPR } = await import('./helpers');
    const id = await approvedPR(t, HIGH.map((l) => ({ ...l, vendor: 'VND-001' })));
    const pr = await getPR(t.adm, id);
    expect(pr.status).toBe('APPROVED');
    expect(Number(pr.finalTotal)).toBe(6_000_000);
  });
});
