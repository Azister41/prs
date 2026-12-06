import type { Tx } from '@/lib/prisma';
import type { SequenceType } from '@prisma/client';

/**
 * Format: PR-YYYYMM-0001. INSERT ... ON CONFLICT DO UPDATE bersifat atomik di PostgreSQL,
 * jadi dua transaksi paralel tidak pernah mendapat nomor yang sama (bahkan pada bulan pertama).
 */
export async function nextNumber(tx: Tx, type: SequenceType, now = new Date()) {
  const period = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const rows = await tx.$queryRaw<{ lastSeq: number }[]>`
    INSERT INTO "DocumentSequence" ("type", "period", "lastSeq")
    VALUES (${type}::"SequenceType", ${period}, 1)
    ON CONFLICT ("type", "period") DO UPDATE SET "lastSeq" = "DocumentSequence"."lastSeq" + 1
    RETURNING "lastSeq"`;
  return `${type}-${period}-${String(rows[0].lastSeq).padStart(4, '0')}`;
}
