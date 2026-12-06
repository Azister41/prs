'use client';
import { useCallback, useEffect, useState } from 'react';

export type Meta = { page: number; limit: number; total: number; totalPages: number };
export class ApiError extends Error {
  constructor(public status: number, message: string, public errors: { field?: string; message?: string }[] = []) { super(message); }
}

export async function api<T = any>(path: string, init?: { method?: string; body?: unknown }) {
  const res = await fetch(`/api${path}`, {
    method: init?.method ?? 'GET', credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (res.status === 401 && !location.pathname.startsWith('/login')) location.href = '/login';
  if (!res.ok || !json?.success) throw new ApiError(res.status, json?.message ?? 'Terjadi kesalahan pada server', json?.errors ?? []);
  return json as { success: true; message: string; data: T; meta?: Meta };
}

/** Fetch + state sederhana. Data lama dipertahankan saat pindah halaman agar tabel tidak berkedip. */
export function useApi<T = any>(path: string | null) {
  const [s, setS] = useState<{ data?: T; meta?: Meta; loading: boolean; error?: string; status?: number }>({ loading: !!path });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) { setS({ loading: false }); return; }
    let alive = true;
    setS((x) => ({ ...x, loading: true, error: undefined, status: undefined }));
    api<T>(path)
      .then((r) => alive && setS({ data: r.data, meta: r.meta, loading: false }))
      .catch((e: ApiError) => alive && setS((x) => ({ ...x, loading: false, error: e.message, status: e.status })));
    return () => { alive = false; };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...s, reload };
}

export function useDebounce<T>(value: T, ms = 400) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
