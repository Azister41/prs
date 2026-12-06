import { resources } from '@/server/crud';
export const GET = resources.departments.get;
export const PATCH = resources.departments.update!;
export const DELETE = resources.departments.remove!;
