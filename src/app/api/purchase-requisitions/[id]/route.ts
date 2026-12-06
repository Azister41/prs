import { route, readJson } from '@/lib/api';
import { prUpdate } from '@/server/validators';
import { deletePR, getPR, updatePR } from '@/server/services/prService';

export const GET = route({}, async ({ params, actor }) => ({ message: 'OK', data: await getPR(params.id, actor) }));
export const PATCH = route({ roles: ['REQUESTOR', 'DEPARTMENT_HEAD', 'WAREHOUSE', 'PURCHASING', 'ADMIN'] }, async ({ req, params, actor }) => ({
  message: 'PR berhasil diperbarui', data: await updatePR(params.id, actor, await readJson(req, prUpdate)) }));
export const DELETE = route({ roles: ['REQUESTOR', 'DEPARTMENT_HEAD', 'WAREHOUSE', 'PURCHASING', 'ADMIN'] }, async ({ params, actor }) => ({
  message: 'PR berhasil dihapus', data: await deletePR(params.id, actor) }));
