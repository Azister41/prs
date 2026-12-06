import type { PrismaClient } from '@prisma/client';
import type { Tx } from '@/lib/prisma';

export const SETTINGS = {
  approvalLimit: 'approval.limit',
  escalationHours: 'approval.escalationHours',
  reminderDays: 'pr.reminderDaysBeforeNeeded',
  taxPercent: 'po.defaultTaxPercent',
} as const;

export async function getSetting<T>(db: Tx | PrismaClient, key: string, fallback: T): Promise<T> {
  const row = await db.appSetting.findUnique({ where: { key } });
  return (row?.value as T | undefined) ?? fallback;
}
