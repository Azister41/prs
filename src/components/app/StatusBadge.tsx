import { Badge } from '@/components/ui/badge';
import { PRIORITY_COLOR, PRIORITY_LABEL, STATUS_COLOR, STATUS_LABEL } from '@/lib/labels';

export const StatusBadge = ({ status }: { status: string }) =>
  <Badge className={STATUS_COLOR[status] ?? 'bg-slate-100 text-slate-700'}>{STATUS_LABEL[status] ?? status}</Badge>;
export const PriorityBadge = ({ priority }: { priority: string }) =>
  <Badge className={PRIORITY_COLOR[priority] ?? ''}>{PRIORITY_LABEL[priority] ?? priority}</Badge>;
