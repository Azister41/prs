import { route } from '@/lib/api';
import { unreadCount } from '@/server/services/notificationService';
export const GET = route({}, async ({ actor }) => ({ message: 'OK', data: { count: await unreadCount(actor.id) } }));
