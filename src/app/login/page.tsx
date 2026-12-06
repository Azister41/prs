'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ErrorBanner } from '@/components/app/states';
import { api } from '@/lib/client';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(undefined);
    try {
      const r = await api<{ redirectTo: string }>('/auth/login', { method: 'POST', body: { email, password } });
      router.push(r.data.redirectTo); router.refresh();
    } catch (err: any) { setError(err.message); setBusy(false); }
  }
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <p className="text-2xl font-bold text-primary">PRS</p>
          <CardTitle>Purchase Requisition System</CardTitle>
          <p className="text-sm text-muted-foreground">Masuk dengan akun perusahaan Anda</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <ErrorBanner message={error} />
            <div><Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div><Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
            <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Memproses…' : 'Masuk'}</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
