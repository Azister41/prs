import { z, ZodTypeAny } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { route, readJson, readQuery } from '@/lib/api';
import { listQuery, pageMeta, buildOrderBy } from '@/lib/pagination';
import { notFound, AppError } from '@/lib/errors';
import { ROLES, RoleName, Actor } from '@/lib/types';
import { withTx } from './tx';
import { audit } from './services/auditService';

const ALL = ROLES as readonly RoleName[];

type Cfg = {
  model: string; entityType: string;
  createSchema?: ZodTypeAny; updateSchema?: ZodTypeAny;
  readRoles?: readonly RoleName[]; writeRoles?: readonly RoleName[];
  searchFields: string[]; filters?: string[]; boolFilters?: string[];
  sortFields: string[]; defaultSort?: string;
  include?: object; softDelete?: boolean; readOnly?: boolean;
  prepare?: (data: any, mode: 'create' | 'update') => Promise<any>;
  sanitize?: (row: any) => any;
  guardRemove?: (id: string, a: Actor) => void;
};

/** Generator CRUD generik: validasi Zod, pagination/search/filter/sort, audit log di setiap operasi tulis. */
export function crud(c: Cfg) {
  const read = c.readRoles ?? ALL;
  const write = c.writeRoles ?? (['ADMIN'] as RoleName[]);
  const clean = c.sanitize ?? ((r: any) => r);
  const delegate = (db: any) => db[c.model];

  const list = route({ roles: read }, async ({ req }) => {
    const q = readQuery(req, listQuery.extend(Object.fromEntries([...(c.filters ?? []), ...(c.boolFilters ?? [])].map((f) => [f, z.string().optional()]))));
    const where: any = {};
    for (const f of c.filters ?? []) if (q[f]) where[f] = q[f];
    for (const f of c.boolFilters ?? []) if (q[f] !== undefined) where[f] = q[f] === 'true';
    if (q.search) where.OR = c.searchFields.map((f) => ({ [f]: { contains: q.search, mode: 'insensitive' } }));
    const [rows, total] = await prisma.$transaction([
      delegate(prisma).findMany({ where, include: c.include, orderBy: buildOrderBy(q.sortBy, c.sortFields, q.order, c.defaultSort ?? c.sortFields[0]),
        skip: (q.page - 1) * q.limit, take: q.limit }),
      delegate(prisma).count({ where }),
    ]);
    return { message: 'Data berhasil diambil', data: rows.map(clean), meta: pageMeta(q.page, q.limit, total) };
  });

  const get = route({ roles: read }, async ({ params }) => {
    const row = await delegate(prisma).findUnique({ where: { id: params.id }, include: c.include });
    if (!row) throw notFound(c.entityType);
    return { message: 'Data berhasil diambil', data: clean(row) };
  });

  if (c.readOnly) return { list, get };

  const create = route({ roles: write }, async ({ req, actor }) => {
    let data = await readJson(req, c.createSchema!);
    if (c.prepare) data = await c.prepare(data, 'create');
    const row = await withTx(async (tx) => {
      const r = await delegate(tx).create({ data, include: c.include });
      await audit(tx, actor, { action: `${c.entityType.toUpperCase()}_CREATED`, entityType: c.entityType, entityId: r.id, after: clean(r) });
      return r;
    });
    return { message: `${c.entityType} berhasil dibuat`, data: clean(row), status: 201 };
  });

  const update = route({ roles: write }, async ({ req, params, actor }) => {
    let data = await readJson(req, c.updateSchema!);
    if (c.prepare) data = await c.prepare(data, 'update');
    const row = await withTx(async (tx) => {
      const before = await delegate(tx).findUnique({ where: { id: params.id } });
      if (!before) throw notFound(c.entityType);
      const r = await delegate(tx).update({ where: { id: params.id }, data, include: c.include });
      await audit(tx, actor, { action: `${c.entityType.toUpperCase()}_UPDATED`, entityType: c.entityType, entityId: r.id, before: clean(before), after: clean(r) });
      return r;
    });
    return { message: `${c.entityType} berhasil diperbarui`, data: clean(row) };
  });

  const remove = route({ roles: write }, async ({ params, actor }) => {
    c.guardRemove?.(params.id, actor);
    await withTx(async (tx) => {
      const before = await delegate(tx).findUnique({ where: { id: params.id } });
      if (!before) throw notFound(c.entityType);
      if (c.softDelete) await delegate(tx).update({ where: { id: params.id }, data: { isActive: false } });
      else await delegate(tx).delete({ where: { id: params.id } });
      await audit(tx, actor, { action: `${c.entityType.toUpperCase()}_${c.softDelete ? 'DEACTIVATED' : 'DELETED'}`, entityType: c.entityType, entityId: params.id, before: clean(before) });
    });
    return { message: c.softDelete ? `${c.entityType} dinonaktifkan` : `${c.entityType} dihapus` };
  });

  return { list, get, create, update, remove };
}

const str = z.string().trim().min(1);
const opt = z.string().trim().optional().nullable();
const hash = async (d: any) => {
  if (d.password) { d.passwordHash = await bcrypt.hash(d.password, 12); }
  delete d.password; return d;
};

const userBase = z.object({
  name: str, email: z.string().trim().toLowerCase().email(), employeeId: str,
  departmentId: z.string().optional().nullable(), roleId: z.string(), isActive: z.boolean().default(true),
});

export const resources = {
  users: crud({
    model: 'user', entityType: 'User', readRoles: ['ADMIN', 'MANAGEMENT'],
    createSchema: userBase.extend({ password: z.string().min(8, 'Password minimal 8 karakter') }),
    updateSchema: userBase.partial().extend({ password: z.string().min(8).optional() }),
    searchFields: ['name', 'email', 'employeeId'], filters: ['roleId', 'departmentId'], boolFilters: ['isActive'],
    sortFields: ['name', 'email', 'createdAt'], defaultSort: 'name',
    include: { role: true, department: { select: { id: true, name: true, code: true } } }, softDelete: true,
    prepare: (d) => hash(d), sanitize: ({ passwordHash, ...r }) => r,
    guardRemove: (id, a) => { if (id === a.id) throw new AppError(409, 'Tidak dapat menonaktifkan akun sendiri'); },
  }),
  departments: crud({
    model: 'department', entityType: 'Department',
    createSchema: z.object({ name: str, code: str.toUpperCase(), headUserId: z.string().optional().nullable() }),
    updateSchema: z.object({ name: str.optional(), code: str.toUpperCase().optional(), headUserId: z.string().optional().nullable() }),
    searchFields: ['name', 'code'], sortFields: ['name', 'code'], defaultSort: 'name',
    include: { head: { select: { id: true, name: true } } },
  }),
  items: crud({
    model: 'item', entityType: 'Item',
    createSchema: z.object({ code: str, name: str, description: opt, categoryId: z.string(), unitId: z.string(),
      minimumStock: z.coerce.number().min(0).default(0), preferredVendorId: z.string().optional().nullable(), isActive: z.boolean().default(true) }),
    updateSchema: z.object({ code: str.optional(), name: str.optional(), description: opt, categoryId: z.string().optional(), unitId: z.string().optional(),
      minimumStock: z.coerce.number().min(0).optional(), preferredVendorId: z.string().optional().nullable(), isActive: z.boolean().optional() }),
    searchFields: ['name', 'code', 'description'], filters: ['categoryId', 'unitId'], boolFilters: ['isActive'],
    sortFields: ['name', 'code', 'createdAt'], defaultSort: 'name',
    include: { category: true, unit: true, preferredVendor: { select: { id: true, name: true } } }, softDelete: true,
  }),
  itemCategories: crud({
    model: 'itemCategory', entityType: 'ItemCategory',
    createSchema: z.object({ name: str, code: str, description: opt, requiresFinanceApproval: z.boolean().default(false) }),
    updateSchema: z.object({ name: str.optional(), code: str.optional(), description: opt, requiresFinanceApproval: z.boolean().optional() }),
    searchFields: ['name', 'code'], sortFields: ['name', 'code'], defaultSort: 'name',
  }),
  units: crud({
    model: 'unit', entityType: 'Unit',
    createSchema: z.object({ name: str, code: str.toUpperCase() }),
    updateSchema: z.object({ name: str.optional(), code: str.toUpperCase().optional() }),
    searchFields: ['name', 'code'], sortFields: ['code', 'name'], defaultSort: 'code',
  }),
  vendors: crud({
    model: 'vendor', entityType: 'Vendor',
    createSchema: z.object({ code: str, name: str, address: opt, phone: opt, email: z.string().email().optional().nullable(),
      contactPerson: opt, taxNumber: opt, isActive: z.boolean().default(true) }),
    updateSchema: z.object({ code: str.optional(), name: str.optional(), address: opt, phone: opt, email: z.string().email().optional().nullable(),
      contactPerson: opt, taxNumber: opt, isActive: z.boolean().optional() }),
    searchFields: ['name', 'code', 'contactPerson'], boolFilters: ['isActive'], sortFields: ['name', 'code'], defaultSort: 'name', softDelete: true,
  }),
  warehouses: crud({
    model: 'warehouse', entityType: 'Warehouse',
    createSchema: z.object({ code: str, name: str, location: opt, isActive: z.boolean().default(true) }),
    updateSchema: z.object({ code: str.optional(), name: str.optional(), location: opt, isActive: z.boolean().optional() }),
    searchFields: ['name', 'code'], boolFilters: ['isActive'], sortFields: ['name', 'code'], defaultSort: 'name', softDelete: true,
  }),
  roles: crud({ model: 'role', entityType: 'Role', readOnly: true, searchFields: ['name'], sortFields: ['name'], defaultSort: 'name' }),
};
