import { prisma } from '@/lib/prisma';
import { withTx } from '../tx';
import { getSetting, SETTINGS } from '../settings';
import { audit } from '../services/auditService';
import { notify, usersByRole, departmentHeadId } from '../services/notificationService';
import { ESCALATION_ROLE } from '../services/approvalService';

const OPEN = ['PENDING_DEPARTMENT_APPROVAL', 'PENDING_FINANCE_APPROVAL', 'PENDING_PURCHASING_REVIEW', 'APPROVED'] as const;

/** Event 7: PR mendekati neededDate tetapi belum diproses → Purchasing + Dept Head (maks. 1x per 24 jam). */
export async function runDeadlineReminders() {
  const days = await getSetting<number>(prisma, SETTINGS.reminderDays, 2);
  const prs = await prisma.purchaseRequisition.findMany({
    where: { status: { in: [...OPEN] }, neededDate: { lte: new Date(Date.now() + days * 86_400_000) } },
  });
  for (const pr of prs) {
    await withTx(async (tx, after) => {
      const recipients = [...(await usersByRole(tx, 'PURCHASING')), await departmentHeadId(tx, pr.departmentId)].filter((x): x is string => !!x);
      await notify(tx, after, recipients.map((userId) => ({
        userId, type: 'PR_DEADLINE_REMINDER' as const, entityType: 'PurchaseRequisition', entityId: pr.id, dedupeHours: 24,
        title: 'PR mendekati tanggal kebutuhan',
        message: `PR ${pr.prNumber} dibutuhkan pada ${pr.neededDate.toLocaleDateString('id-ID')} tetapi belum selesai diproses (${pr.status})` })));
    });
  }
  return { checked: prs.length };
}

/** Event 8: approval PENDING > X jam → eskalasi ke atasan berikutnya (yang kemudian juga berwenang memutuskan). */
export async function runEscalations() {
  const hours = await getSetting<number>(prisma, SETTINGS.escalationHours, 24);
  const pending = await prisma.approval.findMany({
    where: { status: 'PENDING', escalatedAt: null, createdAt: { lt: new Date(Date.now() - hours * 3_600_000) } },
    include: { purchaseRequisition: true },
  });
  let escalated = 0;
  for (const ap of pending) {
    if (ap.purchaseRequisition.currentLevel !== ap.level) continue; // PR sudah berpindah tahap / dibatalkan
    await withTx(async (tx, after) => {
      const { count } = await tx.approval.updateMany({ where: { id: ap.id, escalatedAt: null, status: 'PENDING' }, data: { escalatedAt: new Date() } });
      if (!count) return;
      const to = ESCALATION_ROLE[ap.level];
      await notify(tx, after, (await usersByRole(tx, to)).map((userId) => ({
        userId, type: 'APPROVAL_ESCALATION' as const, entityType: 'PurchaseRequisition', entityId: ap.purchaseRequisitionId,
        title: 'Eskalasi approval', message: `PR ${ap.purchaseRequisition.prNumber} belum diputuskan lebih dari ${hours} jam pada tahap ${ap.level}` })));
      await audit(tx, null, { action: 'APPROVAL_ESCALATED', entityType: 'Approval', entityId: ap.id, after: { level: ap.level, escalatedTo: to } });
      escalated++;
    });
  }
  return { escalated };
}
