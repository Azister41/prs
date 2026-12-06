'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { api, useApi } from '@/lib/client';
import { PRIORITY_LABEL } from '@/lib/labels';
import { rupiah } from '@/lib/utils';
import { ErrorBanner } from './states';

const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD (waktu lokal)

const itemSchema = z.object({
  itemId: z.string().optional(),
  itemNameSnapshot: z.string().trim().min(1, 'Nama barang wajib diisi'),
  specification: z.string().optional(),
  quantity: z.number({ invalid_type_error: 'Isi quantity' }).positive('Quantity harus lebih dari 0'),
  unitId: z.string().min(1, 'Pilih unit'),
  estimatedUnitPrice: z.number({ invalid_type_error: 'Isi harga' }).min(0, 'Tidak boleh negatif'),
  reason: z.string().optional(),
});
const schema = z.object({
  title: z.string().trim().min(3, 'Judul minimal 3 karakter'),
  description: z.string().optional(),
  neededDate: z.string().min(1, 'Tanggal kebutuhan wajib diisi').refine((d) => d >= today(), 'Tanggal tidak boleh di masa lalu'),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']),
  items: z.array(itemSchema).min(1, 'Minimal 1 item'),
});
type FormValues = z.infer<typeof schema>;
const emptyItem = { itemId: '', itemNameSnapshot: '', specification: '', quantity: 1, unitId: '', estimatedUnitPrice: 0, reason: '' };

export function PRForm({ initial }: { initial?: any }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const catalog = useApi<any[]>('/items?limit=100&isActive=true&sortBy=name&order=asc');
  const units = useApi<any[]>('/units?limit=100');

  const { register, control, handleSubmit, setValue, watch, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: initial ? {
      title: initial.title, description: initial.description ?? '', neededDate: initial.neededDate.slice(0, 10), priority: initial.priority,
      items: initial.items.map((i: any) => ({ itemId: i.itemId ?? '', itemNameSnapshot: i.itemNameSnapshot, specification: i.specification ?? '',
        quantity: Number(i.quantity), unitId: i.unitId, estimatedUnitPrice: Number(i.estimatedUnitPrice), reason: i.reason ?? '' })),
    } : { title: '', description: '', neededDate: '', priority: 'NORMAL', items: [emptyItem] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const items = watch('items');
  const total = (items ?? []).reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.estimatedUnitPrice) || 0), 0);

  function pickCatalog(idx: number, id: string) {
    const it = catalog.data?.find((c) => c.id === id);
    setValue(`items.${idx}.itemId`, id);
    if (it) {
      setValue(`items.${idx}.itemNameSnapshot`, it.name, { shouldValidate: true });
      setValue(`items.${idx}.unitId`, it.unitId, { shouldValidate: true });
    } else { setValue(`items.${idx}.itemNameSnapshot`, ''); }
  }

  const save = (andSubmit: boolean) => handleSubmit(async (v) => {
    setBusy(true); setError(undefined);
    const body = { ...v, description: v.description || null, items: v.items.map((i) => ({
      itemId: i.itemId || null, itemNameSnapshot: i.itemNameSnapshot, specification: i.specification || null, quantity: i.quantity,
      unitId: i.unitId, estimatedUnitPrice: i.estimatedUnitPrice, reason: i.reason || null })) };
    try {
      const r = initial
        ? await api(`/purchase-requisitions/${initial.id}`, { method: 'PATCH', body })
        : await api<any>('/purchase-requisitions', { method: 'POST', body });
      const id = initial?.id ?? (r.data as any).id;
      if (andSubmit) await api(`/purchase-requisitions/${id}/submit`, { method: 'POST' });
      router.push(`/purchase-requisitions/${id}`);
    } catch (e: any) {
      setError(e.errors?.length ? `${e.message}: ${e.errors.map((x: any) => x.message).join('; ')}` : e.message);
      setBusy(false);
    }
  });

  const err = (m?: { message?: string }) => m?.message && <p className="mt-1 text-xs text-destructive">{m.message}</p>;

  return (
    <form className="space-y-4 pb-24 sm:pb-6" onSubmit={(e) => e.preventDefault()}>
      <Card>
        <CardHeader><CardTitle>Informasi PR</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label htmlFor="title">Judul / keperluan *</Label>
            <Input id="title" placeholder="mis. Penggantian bearing mesin packing 2" {...register('title')} />{err(errors.title)}</div>
          <div><Label htmlFor="neededDate">Tanggal dibutuhkan *</Label>
            <Input id="neededDate" type="date" min={today()} {...register('neededDate')} />{err(errors.neededDate)}</div>
          <div><Label htmlFor="priority">Prioritas</Label>
            <Select id="priority" {...register('priority')}>{Object.entries(PRIORITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
          <div className="sm:col-span-2"><Label htmlFor="description">Catatan tambahan</Label>
            <Textarea id="description" rows={3} {...register('description')} /></div>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Daftar barang</h2>
          <Button type="button" variant="outline" size="sm" onClick={() => append(emptyItem)}><Plus className="h-4 w-4" />Tambah item</Button></div>
        {typeof errors.items?.message === 'string' && <p className="text-sm text-destructive">{errors.items.message}</p>}

        {fields.map((f, idx) => {
          const isCatalog = !!items?.[idx]?.itemId;
          const e = errors.items?.[idx];
          return (
            <Card key={f.id}><CardContent className="space-y-3 p-4 sm:p-5">
              <div className="flex items-center justify-between"><span className="text-sm font-semibold text-muted-foreground">Item {idx + 1}</span>
                {fields.length > 1 && <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => remove(idx)}><Trash2 className="h-4 w-4" />Hapus</Button>}</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2"><Label>Pilih dari katalog</Label>
                  <Select value={items?.[idx]?.itemId ?? ''} onChange={(ev) => pickCatalog(idx, ev.target.value)}>
                    <option value="">— Barang baru (tidak ada di katalog) —</option>
                    {catalog.data?.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
                  </Select></div>
                <div className="sm:col-span-2"><Label>Nama barang *</Label>
                  <Input readOnly={isCatalog} className={isCatalog ? 'bg-muted' : ''} {...register(`items.${idx}.itemNameSnapshot`)} />{err(e?.itemNameSnapshot)}</div>
                <div className="sm:col-span-2"><Label>Spesifikasi</Label>
                  <Input placeholder="Merk, tipe, ukuran, material…" {...register(`items.${idx}.specification`)} /></div>
                <div><Label>Quantity *</Label>
                  <Input type="number" inputMode="decimal" step="any" min="0" {...register(`items.${idx}.quantity`, { valueAsNumber: true })} />{err(e?.quantity)}</div>
                <div><Label>Unit *</Label>
                  <Select disabled={isCatalog} {...register(`items.${idx}.unitId`)}>
                    <option value="">Pilih unit</option>{units.data?.map((u) => <option key={u.id} value={u.id}>{u.code} – {u.name}</option>)}
                  </Select>{err(e?.unitId)}</div>
                <div><Label>Estimasi harga satuan (Rp)</Label>
                  <Input type="number" inputMode="decimal" min="0" {...register(`items.${idx}.estimatedUnitPrice`, { valueAsNumber: true })} />{err(e?.estimatedUnitPrice)}</div>
                <div className="flex flex-col justify-end"><Label>Subtotal</Label>
                  <p className="flex h-10 items-center rounded-md bg-muted px-3 text-sm font-medium">{rupiah((Number(items?.[idx]?.quantity) || 0) * (Number(items?.[idx]?.estimatedUnitPrice) || 0))}</p></div>
                <div className="sm:col-span-2"><Label>Alasan kebutuhan</Label>
                  <Input {...register(`items.${idx}.reason`)} /></div>
              </div>
            </CardContent></Card>
          );
        })}
      </div>

      <ErrorBanner message={error} />
      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card p-3 sm:static sm:rounded-lg sm:border">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">Estimasi total: <span className="text-lg font-bold">{rupiah(total)}</span></p>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button type="button" variant="outline" disabled={busy} onClick={save(false)}>Simpan Draft</Button>
            <Button type="button" disabled={busy} onClick={save(true)}>Simpan &amp; Submit</Button>
          </div>
        </div>
      </div>
    </form>
  );
}
