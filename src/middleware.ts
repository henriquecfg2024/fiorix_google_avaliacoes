import { NextRequest, NextResponse } from 'next/server';
import NextAuth from 'next-auth';
import { authConfig } from './auth.config';
import { evaluateApiCsrfMiddleware } from '@/lib/security/api-csrf-guard';

const nextAuthMiddleware = NextAuth(authConfig).auth;

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith('/api/')) {
    const csrf = evaluateApiCsrfMiddleware(request, pathname);
    if (!csrf.allowed) {
      return NextResponse.json(
        { error: 'Origem da requisição não permitida.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.next();
  }
  return (nextAuthMiddleware as (req: NextRequest) => unknown)(request);
}

export const config = {
  matcher: [
    '/api/:path*',
    '/((?!api|_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|woff2?|webmanifest)$).*)',
  ],
};
