import type { RoleName } from './types';

type U = { id: string; role: RoleName; department?: { id: string } | null };
const OWN: Record<string, RoleName> = { DEPARTMENT_HEAD: 'DEPARTMENT_HEAD', FINANCE_MANAGER: 'FINANCE_MANAGER', PURCHASING: 'PURCHASING' };
const ESC: Record<string, RoleName> = { DEPARTMENT_HEAD: 'FINANCE_MANAGER', PURCHASING: 'FINANCE_MANAGER', FINANCE_MANAGER: 'ADMIN' };

/** Cerminan aturan server untuk menampilkan tombol; server tetap menjadi penentu akhir. */
export function canDecide(user: U, pr: any) {
  const level = pr.currentLevel as string | null;
  if (!level || pr.requestor?.id === user.id) return false;
  const pending = pr.approvals?.find((a: any) => a.level === level && a.status === 'PENDING');
  const own = OWN[level] === user.role;
  const escalated = !!pending?.escalatedAt && ESC[level] === user.role;
  if (!own && !escalated) return false;
  if (level === 'DEPARTMENT_HEAD' && own && user.department?.id !== pr.department?.id) return false;
  return true;
}
export const CANCELLABLE = ['DRAFT', 'SUBMITTED', 'PENDING_DEPARTMENT_APPROVAL', 'PENDING_FINANCE_APPROVAL', 'PENDING_PURCHASING_REVIEW', 'APPROVED'];
