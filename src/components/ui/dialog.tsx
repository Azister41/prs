'use client';
import * as React from 'react';
import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogContent = ({ className, children, ...p }: React.ComponentPropsWithoutRef<typeof D.Content>) => (
  <D.Portal>
    <D.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
    <D.Content
      className={cn('fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border bg-card p-5 shadow-lg max-h-[90vh] overflow-y-auto', className)}
      {...p}>
      {children}
      <D.Close className="absolute right-3 top-3 rounded-sm p-1 opacity-70 hover:opacity-100" aria-label="Tutup"><X className="h-4 w-4" /></D.Close>
    </D.Content>
  </D.Portal>
);
export const DialogHeader = (p: React.HTMLAttributes<HTMLDivElement>) => <div className="flex flex-col gap-1.5 pr-6" {...p} />;
export const DialogFooter = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) =>
  <div className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...p} />;
export const DialogTitle = (p: React.ComponentPropsWithoutRef<typeof D.Title>) => <D.Title className="text-lg font-semibold" {...p} />;
export const DialogDescription = (p: React.ComponentPropsWithoutRef<typeof D.Description>) => <D.Description className="text-sm text-muted-foreground" {...p} />;
