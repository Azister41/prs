import { prisma, Tx } from '@/lib/prisma';

export type After = (job: () => Promise<void>) => void;

// Job async sederhana (in-process). Untuk skala lebih besar ganti dengan BullMQ + Redis.
function enqueue(job: () => Promise<void>, retries = 3, delayMs = 2000) {
  setTimeout(async () => {
    try { await job(); }
    catch (e) {
      console.error('[queue] job gagal', e);
      if (retries > 0) enqueue(job, retries - 1, delayMs * 2);
    }
  }, 0);
}

/** Transaksi + hook "setelah commit" (mis. kirim email) agar tidak memblokir proses utama. */
export async function withTx<T>(fn: (tx: Tx, after: After) => Promise<T>): Promise<T> {
  const hooks: Array<() => Promise<void>> = [];
  const result = await prisma.$transaction((tx) => fn(tx, (j) => { hooks.push(j); }), {
    timeout: 20_000, maxWait: 5_000,
  });
  hooks.forEach((h) => enqueue(h));
  return result;
}
