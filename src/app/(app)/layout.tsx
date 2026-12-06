import { SessionProvider } from '@/components/app/SessionProvider';
import { Shell } from '@/components/app/Shell';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <SessionProvider><Shell>{children}</Shell></SessionProvider>;
}
