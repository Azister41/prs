import { CheckCircle2, Circle, Clock, XCircle } from 'lucide-react';
import { LEVEL_LABEL } from '@/lib/labels';
import { tglJam } from '@/lib/utils';

export function ApprovalTimeline({ pr }: { pr: any }) {
  const steps: { key: string; icon: any; color: string; title: string; sub?: string; note?: string; time?: string }[] = [
    { key: 'created', icon: Circle, color: 'text-slate-500', title: `Dibuat oleh ${pr.requestor?.name}`, time: pr.createdAt },
  ];
  if (pr.submittedAt) steps.push({ key: 'submitted', icon: CheckCircle2, color: 'text-blue-600', title: 'PR diajukan', time: pr.submittedAt });
  for (const a of pr.approvals ?? []) {
    const done = a.status !== 'PENDING';
    steps.push({
      key: a.id, icon: a.status === 'APPROVED' ? CheckCircle2 : a.status === 'REJECTED' ? XCircle : Clock,
      color: a.status === 'APPROVED' ? 'text-emerald-600' : a.status === 'REJECTED' ? 'text-red-600' : 'text-amber-500',
      title: `${LEVEL_LABEL[a.level]} — ${a.status === 'APPROVED' ? 'Disetujui' : a.status === 'REJECTED' ? 'Ditolak' : 'Menunggu keputusan'}`,
      sub: done ? a.approver?.name : a.escalatedAt ? 'Sudah dieskalasi ke atasan' : undefined,
      note: a.note, time: a.decidedAt ?? undefined,
    });
  }
  return (
    <ol className="relative space-y-4">
      {steps.map((s, i) => (
        <li key={s.key} className="flex gap-3">
          <div className="flex flex-col items-center">
            <s.icon className={`h-5 w-5 shrink-0 ${s.color}`} />
            {i < steps.length - 1 && <span className="mt-1 w-px flex-1 bg-border" />}
          </div>
          <div className="pb-1 text-sm">
            <p className="font-medium">{s.title}</p>
            {s.sub && <p className="text-muted-foreground">{s.sub}</p>}
            {s.note && <p className="mt-1 rounded bg-muted px-2 py-1 text-muted-foreground">“{s.note}”</p>}
            {s.time && <p className="text-xs text-muted-foreground">{tglJam(s.time)}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
