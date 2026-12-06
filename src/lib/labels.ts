export const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Draft', SUBMITTED: 'Diajukan', PENDING_DEPARTMENT_APPROVAL: 'Menunggu Kepala Dept.',
  PENDING_PURCHASING_REVIEW: 'Review Purchasing', PENDING_FINANCE_APPROVAL: 'Menunggu Finance', APPROVED: 'Disetujui',
  REJECTED: 'Ditolak', CONVERTED_TO_PO: 'Sudah jadi PO', PARTIALLY_RECEIVED: 'Diterima Sebagian', RECEIVED: 'Diterima',
  CLOSED: 'Selesai', CANCELLED: 'Dibatalkan',
  ISSUED: 'Diterbitkan', COMPLETED: 'Selesai',
};
export const STATUS_COLOR: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700', SUBMITTED: 'bg-blue-100 text-blue-800',
  PENDING_DEPARTMENT_APPROVAL: 'bg-amber-100 text-amber-800', PENDING_FINANCE_APPROVAL: 'bg-orange-100 text-orange-800',
  PENDING_PURCHASING_REVIEW: 'bg-violet-100 text-violet-800', APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-800', CONVERTED_TO_PO: 'bg-cyan-100 text-cyan-800',
  PARTIALLY_RECEIVED: 'bg-teal-100 text-teal-800', RECEIVED: 'bg-green-100 text-green-800',
  CLOSED: 'bg-slate-200 text-slate-700', CANCELLED: 'bg-zinc-200 text-zinc-600',
  ISSUED: 'bg-cyan-100 text-cyan-800', COMPLETED: 'bg-green-100 text-green-800',
};
export const PRIORITY_LABEL: Record<string, string> = { LOW: 'Rendah', NORMAL: 'Normal', HIGH: 'Tinggi', URGENT: 'Mendesak' };
export const PRIORITY_COLOR: Record<string, string> = {
  LOW: 'bg-slate-100 text-slate-700', NORMAL: 'bg-blue-100 text-blue-800', HIGH: 'bg-orange-100 text-orange-800', URGENT: 'bg-red-100 text-red-800',
};
export const LEVEL_LABEL: Record<string, string> = {
  DEPARTMENT_HEAD: 'Kepala Departemen', FINANCE_MANAGER: 'Finance Manager', PURCHASING: 'Purchasing',
};
export const ROLE_LABEL: Record<string, string> = {
  REQUESTOR: 'Requestor', DEPARTMENT_HEAD: 'Kepala Departemen', PURCHASING: 'Purchasing', FINANCE_MANAGER: 'Finance Manager',
  WAREHOUSE: 'Gudang', ADMIN: 'Admin', MANAGEMENT: 'Management',
};
