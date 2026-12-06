import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import * as login from '@/app/api/auth/login/route';
import * as users from '@/app/api/users/route';
import * as prList from '@/app/api/purchase-requisitions/route';
import * as prId from '@/app/api/purchase-requisitions/[id]/route';
import * as prSubmit from '@/app/api/purchase-requisitions/[id]/submit/route';
import * as prApprove from '@/app/api/purchase-requisitions/[id]/approve/route';
import * as prReject from '@/app/api/purchase-requisitions/[id]/reject/route';
import * as prConvert from '@/app/api/purchase-requisitions/[id]/convert-to-po/route';
import * as poList from '@/app/api/purchase-orders/route';
import * as poId from '@/app/api/purchase-orders/[id]/route';
import * as poIssue from '@/app/api/purchase-orders/[id]/issue/route';
import * as grList from '@/app/api/goods-receipts/route';
import * as grComplete from '@/app/api/goods-receipts/[id]/complete/route';

export const api = { login, users, prList, prId, prSubmit, prApprove, prReject, prConvert, poList, poId, poIssue, grList, grComplete };

/** Memanggil route handler langsung (tanpa server HTTP) dengan NextRequest sungguhan. */
export async function call(handler: any, o: { url?: string; method?: string; token?: string; body?: unknown; params?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  const req = new NextRequest(`http://localhost${o.url ?? '/api/test'}`, {
    method: o.method ?? 'GET', headers, body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
  });
  const res: Response = await handler(req, { params: Promise.resolve(o.params ?? {}) });
  const json = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  return { status: res.status, json, res };
}

export async function resetDb() {
  await prisma.$executeRawUnsafe(`TRUNCATE "AuditLog","Notification","StockMovement","Stock","GoodsReceiptItem","GoodsReceipt",
    "PurchaseOrderItem","PurchaseOrder","Approval","PurchaseRequisitionItem","PurchaseRequisition","DocumentSequence" RESTART IDENTITY CASCADE`);
}

const ACCOUNTS = {
  req: 'requestor.produksi', reqMtn: 'requestor.maintenance', kadep: 'kadep.produksi', kadepMtn: 'kadep.maintenance',
  fin: 'finance', pur: 'purchasing', gdg: 'gudang', adm: 'admin', mgmt: 'management',
} as const;
export type Tokens = Record<keyof typeof ACCOUNTS, string>;

export async function loginAs(name: string, password = 'ChangeMe123!') {
  return call(api.login.POST, { method: 'POST', body: { email: `${name}@prs.local`, password } });
}
export async function tokens(): Promise<Tokens> {
  const out: any = {};
  for (const [k, v] of Object.entries(ACCOUNTS)) out[k] = (await loginAs(v)).json.data.token;
  return out;
}

// ── alur bisnis yang dipakai berulang ──
export type Line = { code: string; qty: number; price: number; vendor?: string };
export const nextWeek = () => new Date(Date.now() + 7 * 86_400_000).toISOString();

export async function createPR(token: string, lines: Line[], over: object = {}) {
  const items = [];
  for (const l of lines) {
    const it = await prisma.item.findUniqueOrThrow({ where: { code: l.code } });
    items.push({ itemId: it.id, quantity: l.qty, estimatedUnitPrice: l.price });
  }
  return call(api.prList.POST, { method: 'POST', token, body: { title: 'PR uji', neededDate: nextWeek(), items, ...over } });
}
const act = (mod: any, token: string, id: string, body?: unknown) =>
  call(mod.POST, { method: 'POST', token, params: { id }, body: body ?? {} });
export const submit = (t: string, id: string) => act(api.prSubmit, t, id);
export const approve = (t: string, id: string, note?: string) => act(api.prApprove, t, id, { note });
export const reject = (t: string, id: string, body?: object) => act(api.prReject, t, id, body);
export const getPR = async (t: string, id: string) => (await call(api.prId.GET, { token: t, params: { id } })).json.data;

/** Buat PR → submit → approve semua tahap → status APPROVED (vendor + harga final terisi). */
export async function approvedPR(t: Tokens, lines: Line[]) {
  const created = await createPR(t.req, lines);
  const id: string = created.json.data.id;
  await submit(t.req, id);
  await approve(t.kadep, id);
  let pr = await getPR(t.adm, id);
  if (pr.status === 'PENDING_FINANCE_APPROVAL') { await approve(t.fin, id); pr = await getPR(t.adm, id); }
  const reviewItems = [];
  for (const it of pr.items) {
    const l = lines.find((x) => x.code === it.item.code)!;
    const v = await prisma.vendor.findUniqueOrThrow({ where: { code: l.vendor ?? 'VND-001' } });
    reviewItems.push({ id: it.id, vendorId: v.id, finalUnitPrice: l.price });
  }
  await call(api.prId.PATCH, { method: 'PATCH', token: t.pur, params: { id }, body: { reviewItems } });
  await approve(t.pur, id);
  return id;
}

/** PR approved → convert ke PO → terbitkan semua PO. */
export async function issuedPOs(t: Tokens, lines: Line[]) {
  const prId = await approvedPR(t, lines);
  const conv = await act(api.prConvert, t.pur, prId);
  const pos: any[] = conv.json.data;
  for (const po of pos) await act(api.poIssue, t.pur, po.id);
  return { prId, pos };
}

export async function receive(t: Tokens, poId: string, qty: { received: number; accepted: number; rejected?: number }, poItemIndex = 0) {
  const po = (await call(api.poId.GET, { token: t.adm, params: { id: poId } })).json.data;
  const wh = await prisma.warehouse.findUniqueOrThrow({ where: { code: 'WH-MAIN' } });
  const created = await call(api.grList.POST, { method: 'POST', token: t.gdg, body: {
    purchaseOrderId: poId, warehouseId: wh.id, supplierDeliveryNoteNumber: 'SJ-001',
    items: [{ purchaseOrderItemId: po.items[poItemIndex].id, receivedQuantity: qty.received,
      acceptedQuantity: qty.accepted, rejectedQuantity: qty.rejected ?? qty.received - qty.accepted, batchNumber: 'B-01' }] } });
  if (created.status !== 201) return created;
  return act(api.grComplete, t.gdg, created.json.data.id);
}
