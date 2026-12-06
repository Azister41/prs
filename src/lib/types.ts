export const ROLES = [
  'REQUESTOR', 'DEPARTMENT_HEAD', 'PURCHASING', 'FINANCE_MANAGER',
  'WAREHOUSE', 'ADMIN', 'MANAGEMENT',
] as const;
export type RoleName = (typeof ROLES)[number];

// Nama role hanya dipakai sebagai kunci otorisasi; data role tetap di tabel Role (relasi User.roleId).
export type Actor = {
  id: string;
  name: string;
  email: string;
  role: RoleName;
  departmentId: string | null;
  ip?: string;
  userAgent?: string;
};

export const PR_CREATOR_ROLES: readonly RoleName[] = [
  'REQUESTOR', 'DEPARTMENT_HEAD', 'WAREHOUSE', 'PURCHASING', 'ADMIN',
];
export const REPORT_ROLES: readonly RoleName[] = [
  'ADMIN', 'MANAGEMENT', 'PURCHASING', 'FINANCE_MANAGER', 'DEPARTMENT_HEAD',
];

export const ROLE_HOME: Record<RoleName, string> = {
  REQUESTOR: '/purchase-requisitions',
  DEPARTMENT_HEAD: '/approvals',
  FINANCE_MANAGER: '/approvals',
  PURCHASING: '/approvals',
  WAREHOUSE: '/dashboard',
  ADMIN: '/dashboard',
  MANAGEMENT: '/dashboard',
};
