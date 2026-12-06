'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/app/DataTable';
import { DecisionButtons } from '@/components/app/DecisionButtons';
import { PriorityBadge, StatusBadge } from '@/components/app/StatusBadge';
import { ErrorBanner } from '@/components/app/states';
import { useApi } from '@/lib/client';
import { rupiah, tgl } from '@/lib/utils';

export default function ApprovalQueue() {
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, reload } = useApi<any[]>(`/approvals/queue?page=${page}&limit=10`);
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-bold sm:text-2xl">Antrean Approval</h1>
        <p className="text-sm text-muted-foreground">PR yang menunggu keputusan Anda. Urut berdasarkan prioritas dan tanggal kebutuhan.</p></div>
      <ErrorBanner message={error} />
      <DataTable rows={data} loading={loading} meta={meta} onPage={setPage} emptyTitle="Tidak ada PR yang menunggu keputusan Anda"
        columns={[
          { key: 'no', header: 'No. PR', cell: (r) => <Link className="font-medium text-primary hover:underline" href={`/purchase-requisitions/${r.id}`}>{r.prNumber}</Link> },
          { key: 'title', header: 'Judul', cell: (r) => <span className="line-clamp-2 min-w-[8rem]">{r.title}</span> },
          { key: 'req', header: 'Requestor', hideOnMobile: true, cell: (r) => `${r.requestor?.name} · ${r.department?.name}` },
          { key: 'total', header: 'Total', className: 'text-right', cell: (r) => rupiah(r.estimatedTotal) },
          { key: 'prio', header: 'Prioritas', hideOnMobile: true, cell: (r) => <PriorityBadge priority={r.priority} /> },
          { key: 'need', header: 'Dibutuhkan', hideOnMobile: true, cell: (r) => tgl(r.neededDate) },
          { key: 'st', header: 'Status', hideOnMobile: true, cell: (r) => <StatusBadge status={r.status} /> },
          { key: 'act', header: 'Aksi', cell: (r) => r.currentLevel === 'PURCHASING' || r.status === 'PENDING_PURCHASING_REVIEW'
            ? <Button asChild size="sm"><Link href={`/purchase-requisitions/${r.id}`}>Review</Link></Button>   // Purchasing perlu isi vendor & harga di halaman detail
            : <DecisionButtons size="sm" prId={r.id} prNumber={r.prNumber} onDone={reload} /> },
        ]} />
    </div>
  );
}
