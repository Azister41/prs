'use client';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import type { Meta } from '@/lib/client';
import { cn } from '@/lib/utils';
import { EmptyState, LoadingSkeleton } from './states';

export type Column<T> = { key: string; header: string; cell: (row: T) => ReactNode; className?: string; hideOnMobile?: boolean };

/** Tabel dengan pagination sisi-server (meta dari API). */
export function DataTable<T extends { id: string }>({ columns, rows, loading, meta, onPage, emptyTitle, emptyText }: {
  columns: Column<T>[]; rows?: T[]; loading?: boolean; meta?: Meta; onPage?: (p: number) => void; emptyTitle?: string; emptyText?: string;
}) {
  return (
    <Card className="overflow-hidden">
      {loading && !rows ? <LoadingSkeleton /> : !rows?.length ? <EmptyState title={emptyTitle} text={emptyText} /> : (
        <Table className={cn(loading && 'opacity-60')}>
          <THead><TR className="hover:bg-transparent">
            {columns.map((c) => <TH key={c.key} className={cn(c.hideOnMobile && 'hidden md:table-cell', c.className)}>{c.header}</TH>)}
          </TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>{columns.map((c) =>
                <TD key={c.key} className={cn(c.hideOnMobile && 'hidden md:table-cell', c.className)}>{c.cell(r)}</TD>)}</TR>
            ))}
          </TBody>
        </Table>
      )}
      {meta && meta.total > 0 && (
        <div className="flex flex-col items-center justify-between gap-2 border-t px-3 py-2.5 text-sm sm:flex-row">
          <span className="text-muted-foreground">Halaman {meta.page} dari {meta.totalPages} · {meta.total} data</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={meta.page <= 1} onClick={() => onPage?.(meta.page - 1)}>Sebelumnya</Button>
            <Button variant="outline" size="sm" disabled={meta.page >= meta.totalPages} onClick={() => onPage?.(meta.page + 1)}>Berikutnya</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
