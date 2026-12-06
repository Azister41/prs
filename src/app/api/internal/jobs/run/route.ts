import { NextRequest } from 'next/server';
import { route } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { runDeadlineReminders, runEscalations } from '@/server/jobs/notificationJobs';

// Dipanggil scheduler (cron container / platform cron) tiap ±15 menit dengan header x-cron-secret.
export const POST = route({ public: true }, async ({ req }: { req: NextRequest }) => {
  if (!process.env.CRON_SECRET || req.headers.get('x-cron-secret') !== process.env.CRON_SECRET) throw new AppError(401, 'Tidak diizinkan');
  return { message: 'Job selesai', data: { reminders: await runDeadlineReminders(), escalations: await runEscalations() } };
});
