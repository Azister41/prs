import { NextRequest, NextResponse } from 'next/server';

// Gerbang ringan: hanya cek keberadaan cookie. Validasi token sebenarnya dilakukan API (/api/auth/me).
export function middleware(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith('/login') || req.cookies.has('prs_token')) return NextResponse.next();
  return NextResponse.redirect(new URL('/login', req.url));
}
export const config = { matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'] };
