import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { prisma } from '@/lib/prisma';
import { api, call, createPR, submit, approve, reject, resetDb, tokens, Tokens } from './helpers';

const LOW = [{ code: 'ITM-0001', qty: 1, price: 100_000 }];
const trail = (id: string) => prisma.auditLog.findMany({ where: { entityType: 'PurchaseRequisition', entityId: id }, orderBy: { createdAt: 'asc' } });

describe('Audit log', () => {
  let t: Tokens;
  beforeAll(async () => { t = await tokens(); });
  beforeEach(resetDb);

  it('setiap perubahan status PR menghasilkan audit log dengan user, action, beforeData, afterData', async () => {
    const id = (await createPR(t.req, LOW)).json.data.id;
    await submit(t.req, id);
    await approve(t.kadep, id);

    const logs = await trail(id);
    expect(logs.map((l) => l.action)).toEqual(['PR_CREATED', 'PR_SUBMITTED', 'PR_DEPT_APPROVED']);

    const requestor = await prisma.user.findUniqueOrThrow({ where: { email: 'requestor.produksi@prs.local' } });
    const head = await prisma.user.findUniqueOrThrow({ where: { email: 'kadep.produksi@prs.local' } });
    expect(logs[1].userId).toBe(requestor.id);
    expect(logs[1].beforeData).toMatchObject({ status: 'DRAFT' });
    expect(logs[1].afterData).toMatchObject({ status: 'PENDING_DEPARTMENT_APPROVAL' });
    expect(logs[2].userId).toBe(head.id);
    expect(logs[2].beforeData).toMatchObject({ status: 'PENDING_DEPARTMENT_APPROVAL' });
    expect(logs[2].afterData).toMatchObject({ status: 'PENDING_PURCHASING_REVIEW' });
  });

  it('penolakan dan pembatalan juga tercatat', async () => {
    const a = (await createPR(t.req, LOW)).json.data.id;
    await submit(t.req, a);
    await reject(t.kadep, a, { note: 'Tidak sesuai budget' });
    const rejected = (await trail(a)).find((l) => l.action === 'PR_REJECTED')!;
    expect(rejected.afterData).toMatchObject({ status: 'REJECTED', note: 'Tidak sesuai budget' });

    const b = (await createPR(t.req, LOW)).json.data.id;
    const cancel = await call((await import('@/app/api/purchase-requisitions/[id]/cancel/route')).POST, { method: 'POST', token: t.req, params: { id: b }, body: { reason: 'Batal' } });
    expect(cancel.json.data.status).toBe('CANCELLED');
    expect((await trail(b)).map((l) => l.action)).toContain('PR_CANCELLED');
  });

  it('operasi tulis master data dan login tercatat di audit log', async () => {
    await call((await import('@/app/api/units/route')).POST, { method: 'POST', token: t.adm, body: { name: 'Meter', code: 'MTR' } });
    const log = await prisma.auditLog.findFirst({ where: { action: 'UNIT_CREATED' } });
    expect(log?.afterData).toMatchObject({ code: 'MTR' });
    expect(await prisma.auditLog.count({ where: { action: 'AUTH_LOGIN' } })).toBeGreaterThan(0);
    await prisma.unit.deleteMany({ where: { code: 'MTR' } });
  });
});
