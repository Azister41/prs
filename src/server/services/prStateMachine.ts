import type { Prisma, PRStatus } from '@prisma/client';
import type { Tx } from '@/lib/prisma';
import type { Actor } from '@/lib/types';
import { conflict, notFound } from '@/lib/errors';
import { audit } from './auditService';

export const ALLOWED: Record<PRStatus, PRStatus[]> = {
  DRAFT: ['SUBMITTED', 'PENDING_DEPARTMENT_APPROVAL', 'REJECTED', 'CANCELLED'],
  SUBMITTED: ['PENDING_DEPARTMENT_APPROVAL', 'PENDING_FINANCE_APPROVAL', 'PENDING_PURCHASING_REVIEW', 'REJECTED', 'CANCELLED'],
  PENDING_DEPARTMENT_APPROVAL: ['PENDING_FINANCE_APPROVAL', 'PENDING_PURCHASING_REVIEW', 'REJECTED', 'CANCELLED'],
  PENDING_FINANCE_APPROVAL: ['PENDING_PURCHASING_REVIEW', 'REJECTED', 'CANCELLED'],
  PENDING_PURCHASING_REVIEW: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['CONVERTED_TO_PO', 'PARTIALLY_RECEIVED', 'CANCELLED'],
  CONVERTED_TO_PO: ['APPROVED', 'PARTIALLY_RECEIVED', 'RECEIVED'], // APPROVED: bila PO dibatalkan
  PARTIALLY_RECEIVED: ['RECEIVED', 'CLOSED'],
  RECEIVED: ['CLOSED'],
  CLOSED: [], REJECTED: [], CANCELLED: [],
};

/** Semua perubahan status PR WAJIB lewat sini: validasi transisi + guard konkurensi + audit log. */
export async function transitionPR(tx: Tx, actor: Actor | null, p: {
  id: string; to: PRStatus; action: string; note?: string;
  data?: Prisma.PurchaseRequisitionUncheckedUpdateManyInput;
}) {
  const before = await tx.purchaseRequisition.findUnique({ where: { id: p.id } });
  if (!before) throw notFound('PR');
  if (!ALLOWED[before.status].includes(p.to))
    throw conflict(`Transisi status ${before.status} → ${p.to} tidak diizinkan`);

  const { count } = await tx.purchaseRequisition.updateMany({
    where: { id: p.id, status: before.status },
    data: { ...p.data, status: p.to },
  });
  if (count !== 1) throw conflict('Status PR sudah berubah oleh proses lain, silakan muat ulang');

  const after = await tx.purchaseRequisition.findUniqueOrThrow({ where: { id: p.id } });
  await audit(tx, actor, {
    action: p.action, entityType: 'PurchaseRequisition', entityId: p.id,
    before: { status: before.status, currentLevel: before.currentLevel },
    after: { status: after.status, currentLevel: after.currentLevel, note: p.note },
  });
  return after;
}
