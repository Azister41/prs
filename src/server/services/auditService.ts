import type { Prisma } from '@prisma/client';
import type { Tx } from '@/lib/prisma';
import type { Actor } from '@/lib/types';

const toJson = (v: unknown) =>
  v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue);

export async function audit(
  tx: Tx,
  actor: Actor | null,
  p: { action: string; entityType: string; entityId: string; before?: unknown; after?: unknown },
) {
  await tx.auditLog.create({
    data: {
      userId: actor?.id ?? null,
      action: p.action,
      entityType: p.entityType,
      entityId: p.entityId,
      beforeData: toJson(p.before),
      afterData: toJson(p.after),
      ipAddress: actor?.ip,
      userAgent: actor?.userAgent,
    },
  });
}
