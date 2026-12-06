import { Inbox } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';

export function EmptyState({ title = 'Belum ada data', text }: { title?: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
      <Inbox className="h-10 w-10 text-muted-foreground/60" />
      <p className="font-medium">{title}</p>
      {text && <p className="max-w-sm text-sm text-muted-foreground">{text}</p>}
    </div>
  );
}
export function LoadingSkeleton({ rows = 5 }: { rows?: number }) {
  return <div className="space-y-3 p-4">{Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>;
}
export const ErrorBanner = ({ message }: { message?: string }) =>
  message ? <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{message}</div> : null;
export const SuccessBanner = ({ message }: { message?: string }) =>
  message ? <div role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{message}</div> : null;
