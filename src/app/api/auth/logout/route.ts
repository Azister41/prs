import { prisma } from '@/lib/prisma';
import { route } from '@/lib/api';
import { COOKIE } from '@/lib/auth';

export const POST = route({}, async ({ actor }) => {
  await prisma.auditLog.create({ data: { userId: actor.id, action: 'AUTH_LOGOUT', entityType: 'User', entityId: actor.id, ipAddress: actor.ip, userAgent: actor.userAgent } });
  return { message: 'Logout berhasil', cookies: [{ name: COOKIE, value: '', maxAge: 0 }] };
});
