import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'PRS – Purchase Requisition System', description: 'Sistem pengajuan pembelian internal pabrik', manifest: '/manifest.json', };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="id"><body className="min-h-screen font-sans">{children}</body></html>);
}
