'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { DataTable } from '@/components/app/DataTable';
import { PriorityBadge, StatusBadge } from '@/components/app/StatusBadge';
import { ErrorBanner } from '@/components/app/states';
import { useUser } from '@/components/app/SessionProvider';
import { useApi, useDebounce } from '@/lib/client';
import { PRIORITY_LABEL, STATUS_LABEL } from '@/lib/labels';
import { PR_CREATOR_ROLES } from '@/lib/types';
import { qs, rupiah, tgl } from '@/lib/utils';

const PR_STATUSES = ['DRAFT', 'PENDING_DEPARTMENT_APPROVAL', 'PENDING_FINANCE_APPROVAL', 'PENDING_PURCHASING_REVIEW', 'APPROVED', 'REJECTED', 'CONVERTED_TO_PO', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED'];

function PRList() {
  const user = useUser();
  const sp = useSearchParams();
  const [f, setF] = useState({ page: 1, search: '', status: sp.get('status') ?? '', departmentId: '', priority: '', dateFrom: '', dateTo: '' });
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v, page: 1 }));
  const search = useDebounce(f.search);
  const { data, meta, loading, error } = useApi<any[]>(`/purchase-requisitions${qs({
    page: f.page, limit: 10, search, status: f.status, departmentId: f.departmentId, priority: f.priority,
    dateFrom: f.dateFrom, dateTo: f.dateTo && `${f.dateTo}T23:59:59`, sortBy: 'createdAt', order: 'desc' })}`);
  const depts = useApi<any[]>('/departments?limit=100');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold sm:text-2xl">Purchase Requisition</h1>
        {PR_CREATOR_ROLES.includes(user.role) && <Button asChild><Link href="/purchase-requisitions/new"><Plus className="h-4 w-4" />Buat PR</Link></Button>}
      </div>
      <Card><CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative sm:col-span-2">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Cari no. PR, nama barang, requestor…" value={f.search} onChange={(e) => set('search', e.target.value)} />
        </div>
        <Select value={f.status} onChange={(e) => set('status', e.target.value)} aria-label="Status">
          <option value="">Semua status</option>{PR_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </Select>
        <Select value={f.departmentId} onChange={(e) => set('departmentId', e.target.value)} aria-label="Departemen">
          <option value="">Semua departemen</option>{depts.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
        <Select value={f.priority} onChange={(e) => set('priority', e.target.value)} aria-label="Prioritas">
          <option value="">Semua prioritas</option>{Object.entries(PRIORITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
          <Input type="date" aria-label="Dari tanggal" value={f.dateFrom} onChange={(e) => set('dateFrom', e.target.value)} />
          <Input type="date" aria-label="Sampai tanggal" value={f.dateTo} onChange={(e) => set('dateTo', e.target.value)} />
        </div>
      </CardContent></Card>
      <ErrorBanner message={error} />
      <DataTable rows={data} loading={loading} meta={meta} onPage={(p) => setF((x) => ({ ...x, page: p }))}
        emptyTitle="Tidak ada PR ditemukan" emptyText="Ubah filter atau buat PR baru."
        columns={[
          { key: 'no', header: 'No. PR', cell: (r) => <Link className="font-medium text-primary hover:underline" href={`/purchase-requisitions/${r.id}`}>{r.prNumber}</Link> },
          { key: 'title', header: 'Judul', cell: (r) => <span className="line-clamp-2 min-w-[8rem]">{r.title}</span> },
          { key: 'req', header: 'Requestor', hideOnMobile: true, cell: (r) => r.requestor?.name },
          { key: 'dept', header: 'Departemen', hideOnMobile: true, cell: (r) => r.department?.name },
          { key: 'total', header: 'Total', className: 'text-right', cell: (r) => rupiah(r.estimatedTotal) },
          { key: 'prio', header: 'Prioritas', hideOnMobile: true, cell: (r) => <PriorityBadge priority={r.priority} /> },
          { key: 'need', header: 'Dibutuhkan', hideOnMobile: true, cell: (r) => tgl(r.neededDate) },
          { key: 'st', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
          { key: 'act', header: 'Aksi', cell: (r) => <Button asChild variant="outline" size="sm"><Link href={`/purchase-requisitions/${r.id}`}>Lihat</Link></Button> },
        ]} />
    </div>
  );
}
export default function Page() { return <Suspense><PRList /></Suspense>; }
