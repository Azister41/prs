import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ success: true, message: 'OK', data: { status: 'ok', db: 'up', uptime: process.uptime() } });
  } catch {
    return NextResponse.json({ success: false, message: 'Database tidak dapat dijangkau', errors: [] }, { status: 503 });
  }
}
