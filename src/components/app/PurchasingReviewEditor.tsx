'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { api, useApi } from '@/lib/client';
import { rupiah } from '@/lib/utils';
import { ErrorBanner, SuccessBanner } from './states';

/** Purchasing mengisi vendor + harga final per item sebelum menyetujui PR. */
export function PurchasingReviewEditor({ pr, onSaved }: { pr: any; onSaved: () => void }) {
  const vendors = useApi<any[]>('/vendors?limit=100&isActive=true&sortBy=name&order=asc');
  const [rows, setRows] = useState<Record<string, { vendorId: string; price: string; note: string }>>(() =>
    Object.fromEntries(pr.items.map((i: any) => [i.id, {
      vendorId: i.vendorId ?? i.item?.preferredVendorId ?? '', price: i.finalUnitPrice ?? String(i.estimatedUnitPrice ?? ''), note: i.purchasingNote ?? '' }])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [ok, setOk] = useState<string>();
  const set = (id: string, k: 'vendorId' | 'price' | 'note', v: string) => setRows((r) => ({ ...r, [id]: { ...r[id], [k]: v } }));
  const total = pr.items.reduce((s: number, i: any) => s + Number(i.quantity) * (Number(rows[i.id]?.price) || 0), 0);

  async function save() {
    setBusy(true); setError(undefined); setOk(undefined);
    try {
      await api(`/purchase-requisitions/${pr.id}`, { method: 'PATCH', body: { reviewItems: pr.items.map((i: any) => ({
        id: i.id, vendorId: rows[i.id].vendorId, finalUnitPrice: Number(rows[i.id].price), purchasingNote: rows[i.id].note || null })) } });
      setOk('Review tersimpan. Sekarang Anda dapat menyetujui PR.'); onSaved();
    } catch (e: any) { setError(e.errors?.length ? e.errors.map((x: any) => x.message).join('; ') : e.message); }
    finally { setBusy(false); }
  }
  return (
    <Card>
      <CardHeader><CardTitle>Review Purchasing — vendor &amp; harga final</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {pr.items.map((i: any) => (
          <div key={i.id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_12rem_9rem_1fr]">
            <div><p className="font-medium">{i.itemNameSnapshot}</p>
              <p className="text-xs text-muted-foreground">{Number(i.quantity)} {i.unit?.code} · estimasi {rupiah(i.estimatedUnitPrice)}</p></div>
            <Select aria-label="Vendor" value={rows[i.id].vendorId} onChange={(e) => set(i.id, 'vendorId', e.target.value)}>
              <option value="">Pilih vendor</option>{vendors.data?.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>
            <Input aria-label="Harga final satuan" type="number" inputMode="decimal" min="0" placeholder="Harga final" value={rows[i.id].price} onChange={(e) => set(i.id, 'price', e.target.value)} />
            <Input aria-label="Catatan" placeholder="Catatan (opsional)" value={rows[i.id].note} onChange={(e) => set(i.id, 'note', e.target.value)} />
          </div>
        ))}
        <ErrorBanner message={error} /><SuccessBanner message={ok} />
        <div className="flex items-center justify-between gap-2"><p className="text-sm">Total final: <b>{rupiah(total)}</b></p>
          <Button onClick={save} disabled={busy || pr.items.some((i: any) => !rows[i.id].vendorId || !(Number(rows[i.id].price) > 0))}>{busy ? 'Menyimpan…' : 'Simpan Review'}</Button></div>
      </CardContent>
    </Card>
  );
}
