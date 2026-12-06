import { route } from '@/lib/api';
import { PR_CREATOR_ROLES } from '@/lib/types';
import { submitPR } from '@/server/services/prService';

export const POST = route({ roles: PR_CREATOR_ROLES }, async ({ params, actor }) => ({
  message: 'PR berhasil disubmit', data: await submitPR(params.id, actor) }));
