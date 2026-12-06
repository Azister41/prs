'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '@/components/app/states';
import { api, useApi } from '@/lib/client';
import { cn, tglJam } from '@/lib/utils';

export default function Notifications() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, reload } = useApi<any[]>(`/notifications?page=${page}&limit=15`);

  async function open(n: any) {
    if (!n.isRead) await api(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
    if (n.entityType === 'PurchaseRequisition' && n.entityId) router.push(`/purchase-requisitions/${n.entityId}`); else reload();
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold sm:text-2xl">Notifikasi</h1>
        <Button variant="outline" size="sm" onClick={async () => { await api('/notifications/read-all', { method: 'POST' }); reload(); }}>Tandai semua dibaca</Button>
      </div>
      <ErrorBanner message={error} />
      <Card className="divide-y overflow-hidden">
        {loading && !data ? <LoadingSkeleton /> : !data?.length ? <EmptyState title="Belum ada notifikasi" /> : data.map((n) => (
          <button key={n.id} onClick={() => open(n)} className={cn('flex w-full items-start gap-3 p-4 text-left hover:bg-muted/40', !n.isRead && 'bg-blue-50/60')}>
            <Bell className={cn('mt-0.5 h-4 w-4 shrink-0', n.isRead ? 'text-muted-foreground' : 'text-primary')} />
            <div className="min-w-0 flex-1">
              <p className={cn('text-sm', !n.isRead && 'font-semibold')}>{n.title}</p>
              <p className="text-sm text-muted-foreground">{n.message}</p>
              <p className="mt-1 text-xs text-muted-foreground">{tglJam(n.createdAt)}</p>
            </div>
            {!n.isRead && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Belum dibaca" />}
          </button>
        ))}
      </Card>
      {meta && meta.totalPages > 1 && (
        <div className="flex justify-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</Button>
          <Button variant="outline" size="sm" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>Berikutnya</Button>
        </div>
      )}
    </div>
  );
}
