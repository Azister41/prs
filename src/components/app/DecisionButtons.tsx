'use client';
import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/client';
import { ConfirmDialog } from './ConfirmDialog';

/** Tombol Setujui / Tolak dengan dialog alasan (alasan wajib saat menolak). */
export function DecisionButtons({ prId, prNumber, onDone, size = 'default' }: { prId: string; prNumber: string; onDone: () => void; size?: 'default' | 'sm' }) {
  const [mode, setMode] = useState<'approve' | 'reject' | null>(null);
  const call = (kind: 'approve' | 'reject') => async (note: string) => {
    await api(`/purchase-requisitions/${prId}/${kind}`, { method: 'POST', body: { note: note || undefined } });
    onDone();
  };
  return (
    <>
      <div className="flex gap-2">
        <Button size={size} onClick={() => setMode('approve')}><Check className="h-4 w-4" />Setujui</Button>
        <Button size={size} variant="outline" className="text-destructive" onClick={() => setMode('reject')}><X className="h-4 w-4" />Tolak</Button>
      </div>
      <ConfirmDialog open={mode === 'approve'} onOpenChange={(o) => !o && setMode(null)} title={`Setujui ${prNumber}?`}
        reason="Catatan (opsional)" confirmLabel="Setujui" onConfirm={call('approve')} />
      <ConfirmDialog open={mode === 'reject'} onOpenChange={(o) => !o && setMode(null)} title={`Tolak ${prNumber}?`}
        description="Requestor akan menerima notifikasi beserta alasan penolakan." reason="Alasan penolakan" reasonRequired
        destructive confirmLabel="Tolak PR" onConfirm={call('reject')} />
    </>
  );
}
