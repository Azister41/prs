'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ErrorBanner } from './states';

/** Dialog konfirmasi. Dengan `reason`, menampilkan kolom alasan (wajib bila reasonRequired). */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = 'Ya, lanjutkan', destructive, reason, reasonRequired, onConfirm }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; confirmLabel?: string;
  destructive?: boolean; reason?: string; reasonRequired?: boolean; onConfirm: (reason: string) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function go() {
    if (reason && reasonRequired && text.trim().length < 3) return setError('Alasan wajib diisi (min. 3 karakter)');
    setBusy(true); setError(undefined);
    try { await onConfirm(text.trim()); setText(''); onOpenChange(false); }
    catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { onOpenChange(o); setError(undefined); } }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle>{description && <DialogDescription>{description}</DialogDescription>}</DialogHeader>
        {reason && <div><label className="mb-1.5 block text-sm font-medium">{reason}{reasonRequired && ' *'}</label>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} /></div>}
        <ErrorBanner message={error} />
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Batal</Button>
          <Button variant={destructive ? 'destructive' : 'default'} disabled={busy} onClick={go}>{busy ? 'Memproses…' : confirmLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
