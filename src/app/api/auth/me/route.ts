import { prisma } from '@/lib/prisma';
import { route } from '@/lib/api';
import { ROLE_HOME } from '@/lib/types';

export const GET = route({}, async ({ actor }) => {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: actor.id },
    select: { id: true, name: true, email: true, employeeId: true, role: { select: { name: true } }, department: { select: { id: true, name: true, code: true } } } });
  return { message: 'OK', data: { ...u, role: u.role.name, home: ROLE_HOME[actor.role] } };
});
