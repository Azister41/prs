import { route } from '@/lib/api';
import { markRead } from '@/server/services/notificationService';
export const POST = route({}, async ({ params, actor }) => ({ message: 'Notifikasi ditandai dibaca', data: await markRead(actor.id, params.id) }));
