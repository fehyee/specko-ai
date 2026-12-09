import { NextResponse, type NextRequest } from 'next/server';

import { LEARN_HOST } from '@/lib/learn';

function hostname(request: NextRequest) {
  const raw = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '';
  return raw.split(',')[0]?.trim().split(':')[0]?.toLowerCase() ?? '';
}

function stripLearnPrefix(pathname: string) {
  if (pathname === '/learn' || pathname === '/learn/') return '/';
  if (pathname.startsWith('/learn/')) return pathname.slice('/learn'.length) || '/';
  return null;
}

function passthrough(pathname: string) {
  return (
    pathname.startsWith('/api') ||
    pathname.startsWith('/_next') ||
    pathname === '/offline' ||
    pathname === '/icon' ||
    pathname === '/apple-icon' ||
    pathname === '/opengraph-image' ||
    pathname === '/twitter-image' ||
    pathname.startsWith('/c/')
  );
}

/**
 * learn.specko.ai serves the Specko AI guide at the subdomain root.
 * The same pages stay available at /learn on the main site.
 */
export function middleware(request: NextRequest) {
  if (hostname(request) !== LEARN_HOST) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (passthrough(pathname)) return NextResponse.next();

  if (pathname === '/docs' || pathname === '/docs/') {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url, 308);
  }

  const stripped = stripLearnPrefix(pathname);
  if (stripped) {
    const url = request.nextUrl.clone();
    url.pathname = stripped;
    return NextResponse.redirect(url, 308);
  }

  const url = request.nextUrl.clone();
  url.pathname = pathname === '/' ? '/learn' : `/learn${pathname}`;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-sic-learn-host', '1');
  return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icons/|brand/|cursors/|learn-assets/|avatars/|chains/|loading.gif|manifest.webmanifest|sw.js|workbox-|swe-worker-|fallback-).*)',
  ],
};
