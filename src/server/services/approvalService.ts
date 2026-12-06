import { Prisma, ApprovalLevel, PRStatus } from '@prisma/client';
import type { Tx } from '@/lib/prisma';
import { prisma } from '@/lib/prisma';
import type { Actor, RoleName } from '@/lib/types';
import { badRequest, conflict, forbidden, notFound } from '@/lib/errors';
import { withTx, After } from '../tx';
import { audit } from './auditService';
import { notify, usersByRole, departmentHeadId } from './notificationService';
import { transitionPR } from './prStateMachine';

type Stage = 'PENDING_DEPARTMENT_APPROVAL' | 'PENDING_FINANCE_APPROVAL' | 'PENDING_PURCHASING_REVIEW';

export const LEVEL_BY_STATUS: Partial<Record<PRStatus, ApprovalLevel>> = {
  PENDING_DEPARTMENT_APPROVAL: 'DEPARTMENT_HEAD',
  PENDING_FINANCE_APPROVAL: 'FINANCE_MANAGER',
  PENDING_PURCHASING_REVIEW: 'PURCHASING',
};
const STAGE_LEVEL = LEVEL_BY_STATUS as Record<Stage, ApprovalLevel>;
const OWN_ROLE: Record<ApprovalLevel, RoleName> = {
  DEPARTMENT_HEAD: 'DEPARTMENT_HEAD', FINANCE_MANAGER: 'FINANCE_MANAGER', PURCHASING: 'PURCHASING',
};
// Atasan berikutnya bila approval tidak diputuskan dalam X jam
export const ESCALATION_ROLE: Record<ApprovalLevel, RoleName> = {
  DEPARTMENT_HEAD: 'FINANCE_MANAGER', PURCHASING: 'FINANCE_MANAGER', FINANCE_MANAGER: 'ADMIN',
};

/** Buat approval PENDING untuk tahap berikutnya, pindahkan status PR, kirim notifikasi. */
export async function enterStage(tx: Tx, after: After, a: Actor | null, prId: string, to: Stage, action: string) {
  const level = STAGE_LEVEL[to];
  const pr0 = await tx.purchaseRequisition.findUniqueOrThrow({ where: { id: prId }, include: { requestor: true } });

  let approverId: string | null = null;
  if (level === 'DEPARTMENT_HEAD') {
    approverId = await departmentHeadId(tx, pr0.departmentId);
    if (!approverId) throw badRequest('Departemen belum memiliki kepala departemen. Hubungi Admin.');
  }
  await tx.approval.create({ data: { purchaseRequisitionId: prId, level, approverId, status: 'PENDING' } });
  const pr = await transitionPR(tx, a, { id: prId, to, action, data: { currentApproverId: approverId, currentLevel: level } });

  const msg = `PR ${pr.prNumber} (${pr0.requestor.name}) menunggu persetujuan Anda`;
  const base = { entityType: 'PurchaseRequisition', entityId: prId };
  if (level === 'DEPARTMENT_HEAD')
    await notify(tx, after, [{ ...base, userId: approverId!, type: 'PR_SUBMITTED', title: 'PR baru menunggu approval', message: msg }]);
  else if (level === 'FINANCE_MANAGER')
    await notify(tx, after, (await usersByRole(tx, 'FINANCE_MANAGER')).map((userId) =>
      ({ ...base, userId, type: 'PR_PENDING_FINANCE' as const, title: 'PR menunggu approval Finance', message: msg })));
  else
    await notify(tx, after, (await usersByRole(tx, 'PURCHASING')).map((userId) =>
      ({ ...base, userId, type: 'PR_READY_FOR_PURCHASING' as const, title: 'PR siap direview Purchasing',
         message: `PR ${pr.prNumber} telah disetujui dan menunggu review Purchasing` })));
  return pr;
}

/** Dipanggil saat submit. Jika pengaju adalah kepala departemen, tahap dept head dilewati (tercatat). */
export async function startFlow(tx: Tx, after: After, a: Actor, prId: string, requiresFinance: boolean) {
  const pr = await tx.purchaseRequisition.findUniqueOrThrow({ where: { id: prId } });
  const dept = await tx.department.findUniqueOrThrow({ where: { id: pr.departmentId } });
  if (dept.headUserId && dept.headUserId === pr.requestorId) {
    await tx.approval.create({ data: {
      purchaseRequisitionId: prId, level: 'DEPARTMENT_HEAD', approverId: pr.requestorId,
      status: 'APPROVED', decidedAt: new Date(), note: 'Otomatis: pengaju adalah kepala departemen',
    } });
    await transitionPR(tx, a, { id: prId, to: 'SUBMITTED', action: 'PR_SUBMITTED' });
    return enterStage(tx, after, a, prId,
      requiresFinance ? 'PENDING_FINANCE_APPROVAL' : 'PENDING_PURCHASING_REVIEW', 'PR_AUTO_ROUTED');
  }
  return enterStage(tx, after, a, prId, 'PENDING_DEPARTMENT_APPROVAL', 'PR_SUBMITTED');
}

function assertCanDecide(a: Actor, pr: { requestorId: string; departmentId: string }, level: ApprovalLevel, escalated: boolean) {
  const own = OWN_ROLE[level] === a.role;
  const viaEscalation = escalated && ESCALATION_ROLE[level] === a.role;
  if (!own && !viaEscalation) throw forbidden('Role Anda tidak berwenang pada tahap approval ini');
  if (a.id === pr.requestorId) throw forbidden('Anda tidak dapat memutuskan PR milik sendiri');
  if (level === 'DEPARTMENT_HEAD' && own && a.departmentId !== pr.departmentId)
    throw forbidden('Hanya kepala departemen pengaju yang dapat memutuskan PR ini');
}

export function decide(prId: string, a: Actor, input: { decision: 'APPROVE' | 'REJECT'; note?: string }) {
  return withTx(async (tx, after) => {
    const pr = await tx.purchaseRequisition.findUnique({ where: { id: prId }, include: { items: true } });
    if (!pr) throw notFound('PR');
    const level = LEVEL_BY_STATUS[pr.status];
    if (!level) throw conflict('PR tidak sedang menunggu keputusan');

    const approval = await tx.approval.findFirst({
      where: { purchaseRequisitionId: prId, level, status: 'PENDING' }, orderBy: { createdAt: 'desc' },
    });
    if (!approval) throw conflict('Data approval aktif tidak ditemukan');
    assertCanDecide(a, pr, level, !!approval.escalatedAt);

    const note = input.note?.trim() || undefined;
    if (input.decision === 'REJECT' && !note) throw badRequest('Alasan penolakan wajib diisi');

    const decided = await tx.approval.updateMany({
      where: { id: approval.id, status: 'PENDING' },
      data: { status: input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', note, decidedAt: new Date(), approverId: a.id },
    });
    if (decided.count !== 1) throw conflict('Approval sudah diputuskan oleh pihak lain');
    await audit(tx, a, { action: input.decision === 'APPROVE' ? 'APPROVAL_APPROVED' : 'APPROVAL_REJECTED', entityType: 'Approval', entityId: approval.id,
      before: { status: 'PENDING' }, after: { status: input.decision, level, note } });

    const clear = { currentApproverId: null, currentLevel: null };

    if (input.decision === 'REJECT') {
      const rejected = await transitionPR(tx, a, { id: prId, to: 'REJECTED', action: 'PR_REJECTED', note,
        data: { ...clear, rejectedAt: new Date(), rejectionReason: note } });
      await notify(tx, after, [{ userId: pr.requestorId, type: 'PR_REJECTED', entityType: 'PurchaseRequisition', entityId: prId,
        title: 'PR ditolak', message: `PR ${rejected.prNumber} ditolak (${level}). Alasan: ${note}` }]);
      return rejected;
    }

    if (level === 'DEPARTMENT_HEAD')
      return enterStage(tx, after, a, prId,
        pr.requiresFinanceApproval ? 'PENDING_FINANCE_APPROVAL' : 'PENDING_PURCHASING_REVIEW', 'PR_DEPT_APPROVED');
    if (level === 'FINANCE_MANAGER')
      return enterStage(tx, after, a, prId, 'PENDING_PURCHASING_REVIEW', 'PR_FINANCE_APPROVED');

    // PURCHASING: semua item wajib punya vendor + harga final
    if (!pr.items.length || pr.items.some((i) => !i.vendorId || !i.finalUnitPrice))
      throw badRequest('Lengkapi vendor dan harga final untuk semua item sebelum menyetujui');
    const finalTotal = pr.items.reduce((s, i) => s.plus(i.finalTotalPrice ?? 0), new Prisma.Decimal(0));
    return transitionPR(tx, a, { id: prId, to: 'APPROVED', action: 'PR_APPROVED', note,
      data: { ...clear, approvedAt: new Date(), finalTotal } });
  });
}

/** Antrean approval untuk user login (termasuk approval yang di-eskalasi ke role-nya). */
export function queueWhere(a: Actor): Prisma.PurchaseRequisitionWhereInput {
  const notMine = { requestorId: { not: a.id } };
  const esc = (level: ApprovalLevel) => ({ approvals: { some: { level, status: 'PENDING' as const, escalatedAt: { not: null } } } });
  const or: Prisma.PurchaseRequisitionWhereInput[] = [];
  if (a.role === 'DEPARTMENT_HEAD')
    or.push({ status: 'PENDING_DEPARTMENT_APPROVAL', departmentId: a.departmentId ?? '__none__' });
  if (a.role === 'FINANCE_MANAGER') {
    or.push({ status: 'PENDING_FINANCE_APPROVAL' });
    or.push({ status: 'PENDING_DEPARTMENT_APPROVAL', ...esc('DEPARTMENT_HEAD') });
    or.push({ status: 'PENDING_PURCHASING_REVIEW', ...esc('PURCHASING') });
  }
  if (a.role === 'PURCHASING') or.push({ status: 'PENDING_PURCHASING_REVIEW' });
  if (a.role === 'ADMIN') or.push({ status: 'PENDING_FINANCE_APPROVAL', ...esc('FINANCE_MANAGER') });
  return or.length ? { AND: [notMine, { OR: or }] } : { id: '__none__' };
}

export const approvalQueue = (a: Actor, page: number, limit: number) =>
  prisma.$transaction([
    prisma.purchaseRequisition.findMany({
      where: queueWhere(a), orderBy: [{ priority: 'desc' }, { neededDate: 'asc' }],
      skip: (page - 1) * limit, take: limit,
      include: { requestor: { select: { id: true, name: true } }, department: { select: { id: true, name: true } } },
    }),
    prisma.purchaseRequisition.count({ where: queueWhere(a) }),
  ]);
