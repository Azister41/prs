import { route } from '@/lib/api';
import { markAllRead } from '@/server/services/notificationService';
export const POST = route({}, async ({ actor }) => ({ message: 'Semua notifikasi ditandai dibaca', data: await markAllRead(actor.id) }));
