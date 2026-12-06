import { resources } from '@/server/crud';
export const GET = resources.items.get;
export const PATCH = resources.items.update!;
export const DELETE = resources.items.remove!;
