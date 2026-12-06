'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Ban, Pencil, Send, ShoppingCart, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ApprovalTimeline } from '@/components/app/ApprovalTimeline';
import { ConfirmDialog } from '@/components/app/ConfirmDialog';
import { DecisionButtons } from '@/components/app/DecisionButtons';
import { PurchasingReviewEditor } from '@/components/app/PurchasingReviewEditor';
import { PriorityBadge, StatusBadge } from '@/components/app/StatusBadge';
import { ErrorBanner, LoadingSkeleton, SuccessBanner } from '@/components/app/states';
import { useUser } from '@/components/app/SessionProvider';
import { api, useApi } from '@/lib/client';
import { CANCELLABLE, canDecide } from '@/lib/permissions';
import { rupiah, tgl } from '@/lib/utils';

const Info = ({ label, children }: { label: string; children: React.ReactNode }) =>
  <div><p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p><div className="mt-0.5 text-sm font-medium">{children}</div></div>;

export default function PRDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const user = useUser();
  const { data: pr, error, loading, reload } = useApi<any>(`/purchase-requisitions/${id}`);
  const [dlg, setDlg] = useState<'submit' | 'delete' | 'cancel' | 'po' | null>(null);
  const [msg, setMsg] = useState<string>();

  if (error && !pr) return <ErrorBanner message={error} />;
  if (!pr) return <LoadingSkeleton rows={8} />;

  const owner = pr.requestor.id === user.id;
  const inReview = pr.status === 'PENDING_PURCHASING_REVIEW';
  const decide = canDecide(user, pr);
  const reviewReady = !inReview || pr.items.every((i: any) => i.vendorId && i.finalUnitPrice);
  const showFinal = pr.items.some((i: any) => i.finalUnitPrice);

  const act = (path: string, method = 'POST', body?: unknown) => async () => { await api(path, { method, body }); reload(); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground"><Link href="/purchase-requisitions" className="hover:underline">Purchase Requisition</Link> / {pr.prNumber}</p>
          <h1 className="text-xl font-bold sm:text-2xl">{pr.title}</h1>
          <div className="mt-2 flex gap-2"><StatusBadge status={pr.status} /><PriorityBadge priority={pr.priority} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {owner && pr.status === 'DRAFT' && <>
            <Button asChild variant="outline"><Link href={`/purchase-requisitions/${id}/edit`}><Pencil className="h-4 w-4" />Edit</Link></Button>
            <Button variant="outline" className="text-destructive" onClick={() => setDlg('delete')}><Trash2 className="h-4 w-4" />Hapus</Button>
            <Button onClick={() => setDlg('submit')}><Send className="h-4 w-4" />Submit</Button></>}
          {decide && (reviewReady ? <DecisionButtons prId={id} prNumber={pr.prNumber} onDone={reload} /> :
            <p className="self-center text-sm text-amber-700">Lengkapi vendor &amp; harga final untuk menyetujui.</p>)}
          {user.role === 'PURCHASING' && pr.status === 'APPROVED' && <Button onClick={() => setDlg('po')}><ShoppingCart className="h-4 w-4" />Buat PO</Button>}
          {(owner || user.role === 'ADMIN') && CANCELLABLE.includes(pr.status) && pr.status !== 'DRAFT' &&
            <Button variant="outline" className="text-destructive" onClick={() => setDlg('cancel')}><Ban className="h-4 w-4" />Batalkan PR</Button>}
        </div>
      </div>
      <ErrorBanner message={error} /><SuccessBanner message={msg} />
      {pr.status === 'REJECTED' && pr.rejectionReason && <ErrorBanner message={`Ditolak: ${pr.rejectionReason}`} />}

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <Card><CardContent className="grid gap-4 p-4 pt-4 sm:grid-cols-3 sm:p-5">
            <Info label="Requestor">{pr.requestor.name}</Info>
            <Info label="Departemen">{pr.department.name}</Info>
            <Info label="Tanggal dibutuhkan">{tgl(pr.neededDate)}</Info>
            <Info label="Estimasi total">{rupiah(pr.estimatedTotal)}</Info>
            <Info label="Total final">{rupiah(pr.finalTotal)}</Info>
            <Info label="Jalur approval">{pr.requiresFinanceApproval ? 'Kepala Dept → Finance → Purchasing' : 'Kepala Dept → Purchasing'}</Info>
            {pr.description && <div className="sm:col-span-3"><Info label="Catatan">{pr.description}</Info></div>}
          </CardContent></Card>

          {inReview && user.role === 'PURCHASING' && <PurchasingReviewEditor pr={pr} onSaved={reload} />}

          <Card className="overflow-hidden"><CardHeader><CardTitle>Daftar barang ({pr.items.length})</CardTitle></CardHeader>
            <Table>
              <THead><TR className="hover:bg-transparent"><TH>Barang</TH><TH className="text-right">Qty</TH><TH className="hidden sm:table-cell text-right">Est. harga</TH>
                <TH className="text-right">Subtotal</TH>{showFinal && <><TH>Vendor</TH><TH className="text-right">Harga final</TH></>}</TR></THead>
              <TBody>{pr.items.map((i: any) => (
                <TR key={i.id}>
                  <TD><p className="font-medium">{i.itemNameSnapshot}</p>
                    {i.specification && <p className="text-xs text-muted-foreground">{i.specification}</p>}
                    {i.reason && <p className="text-xs text-muted-foreground">Alasan: {i.reason}</p>}</TD>
                  <TD className="whitespace-nowrap text-right">{Number(i.quantity)} {i.unit?.code}</TD>
                  <TD className="hidden whitespace-nowrap text-right sm:table-cell">{rupiah(i.estimatedUnitPrice)}</TD>
                  <TD className="whitespace-nowrap text-right">{rupiah(i.estimatedTotalPrice)}</TD>
                  {showFinal && <><TD>{i.vendor?.name ?? '-'}</TD><TD className="whitespace-nowrap text-right">{rupiah(i.finalUnitPrice)}</TD></>}
                </TR>))}</TBody>
            </Table>
          </Card>

          {pr.purchaseOrders?.length > 0 && (
            <Card><CardHeader><CardTitle>Purchase Order terkait</CardTitle></CardHeader><CardContent className="space-y-2">
              {pr.purchaseOrders.map((p: any) => (
                <div key={p.id} className="flex items-center justify-between rounded-md border p-3 text-sm">
                  <div><p className="font-medium">{p.poNumber}</p><p className="text-muted-foreground">{p.vendor?.name}</p></div>
                  <div className="text-right"><p>{rupiah(p.grandTotal)}</p><StatusBadge status={p.status} /></div>
                </div>))}
            </CardContent></Card>)}
        </div>

        <Card className="h-fit"><CardHeader><CardTitle>Riwayat approval</CardTitle></CardHeader>
          <CardContent><ApprovalTimeline pr={pr} /></CardContent></Card>
      </div>

      <ConfirmDialog open={dlg === 'submit'} onOpenChange={(o) => !o && setDlg(null)} title="Submit PR?"
        description="Setelah disubmit, PR tidak dapat diedit dan akan dikirim ke kepala departemen." confirmLabel="Submit" onConfirm={act(`/purchase-requisitions/${id}/submit`)} />
      <ConfirmDialog open={dlg === 'delete'} onOpenChange={(o) => !o && setDlg(null)} title="Hapus draft PR?" destructive confirmLabel="Hapus"
        description="Draft akan dihapus permanen." onConfirm={async () => { await api(`/purchase-requisitions/${id}`, { method: 'DELETE' }); router.push('/purchase-requisitions'); }} />
      <ConfirmDialog open={dlg === 'cancel'} onOpenChange={(o) => !o && setDlg(null)} title="Batalkan PR?" destructive confirmLabel="Batalkan PR"
        reason="Alasan pembatalan (opsional)" onConfirm={async (reason) => { await api(`/purchase-requisitions/${id}/cancel`, { method: 'POST', body: { reason: reason || undefined } }); reload(); }} />
      <ConfirmDialog open={dlg === 'po'} onOpenChange={(o) => !o && setDlg(null)} title="Buat Purchase Order?"
        description="Item dikelompokkan per vendor; satu PO dibuat untuk setiap vendor. PO berstatus Draft sampai diterbitkan." confirmLabel="Buat PO"
        onConfirm={async () => { const r = await api<any[]>(`/purchase-requisitions/${id}/convert-to-po`, { method: 'POST', body: {} });
          setMsg(`PO dibuat: ${r.data.map((p) => p.poNumber).join(', ')}`); reload(); }} />
    </div>
  );
}
