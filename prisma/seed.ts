import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const ROLES: [string, string][] = [
  ['REQUESTOR', 'Pengaju PR'], ['DEPARTMENT_HEAD', 'Kepala departemen'], ['PURCHASING', 'Purchasing'],
  ['FINANCE_MANAGER', 'Finance manager'], ['WAREHOUSE', 'Gudang'], ['ADMIN', 'Administrator'], ['MANAGEMENT', 'Manajemen (read-only)'],
];

async function main() {
  const pw = await bcrypt.hash(process.env.SEED_PASSWORD ?? 'ChangeMe123!', 12);

  const roles: Record<string, string> = {};
  for (const [name, description] of ROLES) {
    roles[name] = (await prisma.role.upsert({ where: { name }, update: { description }, create: { name, description } })).id;
  }

  const depts: Record<string, string> = {};
  for (const [code, name] of [['PROD', 'Produksi'], ['WH', 'Gudang'], ['MTN', 'Maintenance'], ['QC', 'Quality Control'], ['ADM', 'Administrasi']]) {
    depts[code] = (await prisma.department.upsert({ where: { code }, update: { name }, create: { code, name } })).id;
  }

  const mk = (employeeId: string, name: string, email: string, role: string, dept?: string) =>
    prisma.user.upsert({ where: { email }, update: {},
      create: { employeeId, name, email, passwordHash: pw, roleId: roles[role], departmentId: dept ? depts[dept] : null } });

  await mk('EMP-0001', 'Administrator', 'admin@prs.local', 'ADMIN', 'ADM');
  const headProd = await mk('EMP-0101', 'Budi Santoso', 'kadep.produksi@prs.local', 'DEPARTMENT_HEAD', 'PROD');
  const headMtn = await mk('EMP-0102', 'Siti Rahma', 'kadep.maintenance@prs.local', 'DEPARTMENT_HEAD', 'MTN');
  await prisma.department.update({ where: { code: 'PROD' }, data: { headUserId: headProd.id } });
  await prisma.department.update({ where: { code: 'MTN' }, data: { headUserId: headMtn.id } });
  await mk('EMP-0201', 'Andi Pratama', 'requestor.produksi@prs.local', 'REQUESTOR', 'PROD');
  await mk('EMP-0202', 'Dewi Lestari', 'requestor.maintenance@prs.local', 'REQUESTOR', 'MTN');
  await mk('EMP-0301', 'Rina Purchasing', 'purchasing@prs.local', 'PURCHASING', 'ADM');
  await mk('EMP-0401', 'Hendra Finance', 'finance@prs.local', 'FINANCE_MANAGER', 'ADM');
  await mk('EMP-0501', 'Yoga Gudang', 'gudang@prs.local', 'WAREHOUSE', 'WH');
  await mk('EMP-0601', 'Direktur Operasional', 'management@prs.local', 'MANAGEMENT', 'ADM');

  const units: Record<string, string> = {};
  for (const [code, name] of [['PCS', 'Pieces'], ['KG', 'Kilogram'], ['LTR', 'Liter'], ['BOX', 'Box'], ['ROLL', 'Roll']])
    units[code] = (await prisma.unit.upsert({ where: { code }, update: { name }, create: { code, name } })).id;

  const cats: Record<string, string> = {};
  for (const [code, name, fin] of [['SPR', 'Sparepart', false], ['CNS', 'Consumable', false], ['RAW', 'Bahan Baku', false], ['CPX', 'Mesin & Aset (Capex)', true]] as const)
    cats[code] = (await prisma.itemCategory.upsert({ where: { code }, update: {}, create: { code, name, requiresFinanceApproval: fin } })).id;

  const vendors: string[] = [];
  for (const [code, name] of [['VND-001', 'PT Sumber Teknik'], ['VND-002', 'CV Mitra Industri'], ['VND-003', 'PT Kimia Nusantara']])
    vendors.push((await prisma.vendor.upsert({ where: { code }, update: {}, create: { code, name, isActive: true } })).id);

  for (const [code, name, cat, unit, min, v] of [
    ['ITM-0001', 'Bearing 6204', 'SPR', 'PCS', 10, 0], ['ITM-0002', 'V-Belt B-52', 'SPR', 'PCS', 5, 0],
    ['ITM-0003', 'Oli Hidrolik ISO 68 (20L)', 'CNS', 'LTR', 40, 2], ['ITM-0004', 'Sarung Tangan Safety', 'CNS', 'BOX', 10, 1],
    ['ITM-0005', 'Plastik Roll Packing', 'RAW', 'ROLL', 20, 1],
  ] as const)
    await prisma.item.upsert({ where: { code }, update: {},
      create: { code, name, categoryId: cats[cat], unitId: units[unit], minimumStock: min, preferredVendorId: vendors[v] } });

  await prisma.warehouse.upsert({ where: { code: 'WH-MAIN' }, update: {}, create: { code: 'WH-MAIN', name: 'Gudang Utama', location: 'Area A' } });

  const settings: [string, unknown][] = [
    ['approval.limit', 5_000_000], ['approval.escalationHours', 24], ['pr.reminderDaysBeforeNeeded', 2], ['po.defaultTaxPercent', 11],
  ];
  for (const [key, value] of settings)
    await prisma.appSetting.upsert({ where: { key }, update: {}, create: { key, value: value as any } });

  console.log('Seed selesai. Login: admin@prs.local /', process.env.SEED_PASSWORD ?? 'ChangeMe123!');
}
main().finally(() => prisma.$disconnect());
