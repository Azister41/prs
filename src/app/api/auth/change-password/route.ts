import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { route, readJson } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { withTx } from '@/server/tx';
import { audit } from '@/server/services/auditService';

export const POST = route({}, async ({ req, actor }) => {
  const b = await readJson(req, z.object({
    currentPassword: z.string().min(1), newPassword: z.string().min(8, 'Password baru minimal 8 karakter') }));
  await withTx(async (tx) => {
    const u = await tx.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (!(await bcrypt.compare(b.currentPassword, u.passwordHash))) throw new AppError(422, 'Password saat ini salah');
    await tx.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(b.newPassword, 12) } });
    await audit(tx, actor, { action: 'AUTH_PASSWORD_CHANGED', entityType: 'User', entityId: u.id });
  });
  return { message: 'Password berhasil diubah' };
});
