'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Bell, CheckSquare, FileText, LayoutDashboard, LogOut, Menu, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/client';
import { ROLE_LABEL } from '@/lib/labels';
import type { RoleName } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useUser } from './SessionProvider';

const APPROVERS: RoleName[] = ['DEPARTMENT_HEAD', 'FINANCE_MANAGER', 'PURCHASING', 'ADMIN'];
const NAV: { href: string; label: string; icon: any; roles?: RoleName[] }[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/purchase-requisitions', label: 'Purchase Requisition', icon: FileText },
  { href: '/approvals', label: 'Antrean Approval', icon: CheckSquare, roles: APPROVERS },
  { href: '/notifications', label: 'Notifikasi', icon: Bell },
  // Tahap 2: Purchase Order, Goods Receipt, Master Data, Laporan
];

function NotificationBell() {
  const [count, setCount] = useState(0);
  const path = usePathname();
  useEffect(() => {
    let alive = true;
    const load = () => api<{ count: number }>('/notifications/unread-count').then((r) => alive && setCount(r.data.count)).catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    return () => { alive = false; clearInterval(t); };
  }, [path]);
  return (
    <Button asChild variant="ghost" size="icon" className="relative" aria-label={`Notifikasi, ${count} belum dibaca`}>
      <Link href="/notifications"><Bell className="h-5 w-5" />
        {count > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">{count > 99 ? '99+' : count}</span>}
      </Link>
    </Button>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const user = useUser();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const items = NAV.filter((n) => !n.roles || n.roles.includes(user.role));

  async function logout() { await api('/auth/logout', { method: 'POST' }).catch(() => {}); router.push('/login'); router.refresh(); }

  const nav = (
    <nav className="flex flex-col gap-1 p-3">
      {items.map((n) => {
        const active = path === n.href || path.startsWith(n.href + '/');
        return (
          <Link key={n.href} href={n.href}
            className={cn('flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium', active ? 'bg-primary text-primary-foreground' : 'text-foreground/80 hover:bg-accent')}>
            <n.icon className="h-4 w-4" />{n.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[16rem_1fr]">
      <aside className="hidden border-r bg-card lg:block">
        <div className="flex h-14 items-center border-b px-5 text-lg font-bold text-primary">PRS</div>{nav}
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-64 bg-card shadow-xl">
            <div className="flex h-14 items-center justify-between border-b px-5 text-lg font-bold text-primary">
              PRS<Button variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Tutup menu"><X className="h-5 w-5" /></Button>
            </div>{nav}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 sm:px-5">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Buka menu"><Menu className="h-5 w-5" /></Button>
          <div className="ml-auto flex items-center gap-1 sm:gap-3">
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-medium">{user.name}</p>
              <p className="text-xs text-muted-foreground">{ROLE_LABEL[user.role]}{user.department ? ` · ${user.department.name}` : ''}</p>
            </div>
            <NotificationBell />
            <Button variant="outline" size="sm" onClick={logout}><LogOut className="h-4 w-4" /><span className="hidden sm:inline">Keluar</span></Button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-3 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
