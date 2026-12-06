'use client';
import { useParams } from 'next/navigation';
import { PRForm } from '@/components/app/PRForm';
import { ErrorBanner, LoadingSkeleton } from '@/components/app/states';
import { useApi } from '@/lib/client';

export default function EditPR() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useApi<any>(`/purchase-requisitions/${id}`);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold sm:text-2xl">Edit Purchase Requisition</h1>
      <ErrorBanner message={error} />
      {!data && !error ? <LoadingSkeleton /> : data?.status !== 'DRAFT'
        ? (data && <ErrorBanner message="PR hanya dapat diedit saat berstatus Draft." />) : <PRForm initial={data} />}
    </div>
  );
}
