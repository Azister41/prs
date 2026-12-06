import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { route, readJson, clientInfo } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { COOKIE, TOKEN_TTL_SECONDS, signToken } from '@/lib/auth';
import { ROLE_HOME, RoleName } from '@/lib/types';

export const POST = route({ public: true }, async ({ req }) => {
  const body = await readJson(req, z.object({ email: z.string().email(), password: z.string().min(1) }));
  const user = await prisma.user.findUnique({
    where: { email: body.email.toLowerCase() }, include: { role: true, department: true },
  });
  const ok = !!user && user.isActive && (await bcrypt.compare(body.password, user.passwordHash));
  const info = clientInfo(req);
  await prisma.auditLog.create({ data: {
    userId: user?.id, action: ok ? 'AUTH_LOGIN' : 'AUTH_LOGIN_FAILED', entityType: 'User',
    entityId: user?.id ?? body.email, ipAddress: info.ip, userAgent: info.userAgent } });
  if (!ok || !user) throw new AppError(401, 'Email atau password salah');

  const token = await signToken(user.id);
  const role = user.role.name as RoleName;
  return {
    message: 'Login berhasil',
    data: { token, redirectTo: ROLE_HOME[role],
      user: { id: user.id, name: user.name, email: user.email, role, department: user.department && { id: user.department.id, name: user.department.name } } },
    cookies: [{ name: COOKIE, value: token, maxAge: TOKEN_TTL_SECONDS }],
  };
});
