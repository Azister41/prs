'use client';
import { createContext, useContext } from 'react';
import { useApi } from '@/lib/client';
import type { RoleName } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';

export type SessionUser = {
  id: string; name: string; email: string; employeeId: string; role: RoleName; home: string;
  department: { id: string; name: string; code: string } | null;
};
const Ctx = createContext<SessionUser | null>(null);
export const useUser = () => useContext(Ctx)!;

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const { data, error } = useApi<SessionUser>('/auth/me');
  if (error) return <div className="p-8 text-center text-sm text-muted-foreground">Sesi tidak valid. Mengarahkan ke halaman login…</div>;
  if (!data) return <div className="space-y-3 p-6"><Skeleton className="h-12 w-full" /><Skeleton className="h-64 w-full" /></div>;
  return <Ctx.Provider value={data}>{children}</Ctx.Provider>;
}
