'use client';
import Link from 'next/link';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DataTable } from '@/components/app/DataTable';
import { PriorityBadge, StatusBadge } from '@/components/app/StatusBadge';
import { useUser } from '@/components/app/SessionProvider';
import { useApi } from '@/lib/client';
import { REPORT_ROLES } from '@/lib/types';
import { rupiah, tgl } from '@/lib/utils';

function Stat({ label, path, href }: { label: string; path: string | null; href?: string }) {
  const { meta, loading, error } = useApi(path);
  const body = (
    <Card className="transition-shadow hover:shadow-md"><CardContent className="p-4 pt-4 sm:p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      {loading && !meta ? <Skeleton className="mt-2 h-8 w-16" /> : <p className="mt-1 text-3xl font-bold">{error ? '–' : meta?.total ?? 0}</p>}
    </CardContent></Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

const chartCard = (title: string, children: React.ReactNode) => (
  <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent><div className="h-64">{children}</div></CardContent></Card>
);

export default function Dashboard() {
  const user = useUser();
  const isApprover = ['DEPARTMENT_HEAD', 'FINANCE_MANAGER', 'PURCHASING', 'ADMIN'].includes(user.role);
  const canReport = REPORT_ROLES.includes(user.role);
  const recent = useApi<any[]>('/purchase-requisitions?limit=8&sortBy=createdAt&order=desc');
  const monthly = useApi<any>(canReport ? '/reports/purchase-requisitions' : null);
  const spending = useApi<any[]>(canReport ? '/reports/spending-by-department' : null);
  const top = useApi<any[]>(canReport ? '/reports/top-requested-items' : null);
  const q = (s: string) => `/purchase-requisitions?limit=1&status=${s}`;

  return (
    <div className="space-y-5">
      <div><h1 className="text-xl font-bold sm:text-2xl">Dashboard</h1><p className="text-sm text-muted-foreground">Selamat datang, {user.name}</p></div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Stat label="PR menunggu approval saya" path={isApprover ? '/approvals/queue?limit=1' : null} href="/approvals" />
        <Stat label="PR menunggu Purchasing" path={q('PENDING_PURCHASING_REVIEW')} href="/purchase-requisitions?status=PENDING_PURCHASING_REVIEW" />
        <Stat label="PR disetujui" path={q('APPROVED')} href="/purchase-requisitions?status=APPROVED" />
        <Stat label="PR ditolak" path={q('REJECTED')} href="/purchase-requisitions?status=REJECTED" />
        <Stat label="PO terbit" path="/purchase-orders?limit=1&status=ISSUED" />
        <Stat label="Barang belum diterima" path="/purchase-orders?limit=1&status=ISSUED,PARTIALLY_RECEIVED" />
      </div>

      {canReport && (
        <div className="grid gap-4 lg:grid-cols-2">
          {chartCard('Jumlah PR per bulan', (
            <ResponsiveContainer width="100%" height="100%"><BarChart data={monthly.data?.byMonth ?? []}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" fontSize={12} /><YAxis allowDecimals={false} fontSize={12} />
              <Tooltip formatter={(v: any) => [v, 'PR']} /><Bar dataKey="count" fill="hsl(221 83% 45%)" radius={[4, 4, 0, 0]} />
            </BarChart></ResponsiveContainer>))}
          {chartCard('Nilai pengajuan per departemen (PO)', (
            <ResponsiveContainer width="100%" height="100%"><BarChart data={spending.data ?? []}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="code" fontSize={12} />
              <YAxis fontSize={12} tickFormatter={(v) => `${Math.round(v / 1_000_000)} jt`} />
              <Tooltip formatter={(v: any) => [rupiah(v), 'Total']} labelFormatter={(_, p) => p?.[0]?.payload?.name} />
              <Bar dataKey="totalSpending" fill="hsl(160 84% 32%)" radius={[4, 4, 0, 0]} />
            </BarChart></ResponsiveContainer>))}
          <div className="lg:col-span-2">{chartCard('Top 10 item paling sering diajukan', (
            <ResponsiveContainer width="100%" height="100%"><BarChart data={top.data ?? []} layout="vertical" margin={{ left: 24 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} /><XAxis type="number" allowDecimals={false} fontSize={12} />
              <YAxis type="category" dataKey="name" width={140} fontSize={11} /><Tooltip formatter={(v: any) => [v, 'Kali diajukan']} />
              <Bar dataKey="requestCount" fill="hsl(262 83% 58%)" radius={[0, 4, 4, 0]} />
            </BarChart></ResponsiveContainer>))}</div>
        </div>
      )}

      <section className="space-y-2">
        <div className="flex items-center justify-between"><h2 className="font-semibold">PR terbaru</h2>
          <Link href="/purchase-requisitions" className="text-sm text-primary hover:underline">Lihat semua</Link></div>
        <DataTable rows={recent.data} loading={recent.loading} emptyTitle="Belum ada PR" columns={[
          { key: 'no', header: 'No. PR', cell: (r) => <Link className="font-medium text-primary hover:underline" href={`/purchase-requisitions/${r.id}`}>{r.prNumber}</Link> },
          { key: 'title', header: 'Judul', cell: (r) => r.title },
          { key: 'req', header: 'Requestor', hideOnMobile: true, cell: (r) => r.requestor?.name },
          { key: 'total', header: 'Total', hideOnMobile: true, cell: (r) => rupiah(r.estimatedTotal) },
          { key: 'prio', header: 'Prioritas', hideOnMobile: true, cell: (r) => <PriorityBadge priority={r.priority} /> },
          { key: 'need', header: 'Dibutuhkan', hideOnMobile: true, cell: (r) => tgl(r.neededDate) },
          { key: 'st', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
        ]} />
      </section>
    </div>
  );
}
