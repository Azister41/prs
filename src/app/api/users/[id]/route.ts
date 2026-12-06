import { resources } from '@/server/crud';
export const GET = resources.users.get;
export const PATCH = resources.users.update!;
export const DELETE = resources.users.remove!;
