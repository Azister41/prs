import { route, readJson, readQuery } from '@/lib/api';
import { PR_CREATOR_ROLES } from '@/lib/types';
import { prCreate, prListQuery } from '@/server/validators';
import { createPR, listPR } from '@/server/services/prService';

export const GET = route({}, async ({ req, actor }) => {
  const { rows, meta } = await listPR(actor, readQuery(req, prListQuery));
  return { message: 'Data PR berhasil diambil', data: rows, meta };
});
// Semua PR baru selalu berstatus DRAFT
export const POST = route({ roles: PR_CREATOR_ROLES }, async ({ req, actor }) => ({
  message: 'PR draft berhasil dibuat', status: 201, data: await createPR(actor, await readJson(req, prCreate)) }));
