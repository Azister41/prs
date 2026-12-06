import { resources } from '@/server/crud';
export const GET = resources.vendors.get;
export const PATCH = resources.vendors.update!;
export const DELETE = resources.vendors.remove!;
