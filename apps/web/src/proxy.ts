import { NextResponse, type NextRequest } from 'next/server';
import { createNonce } from './shared/security/csp';
import { decideRequest, pageSecurityHeaders } from './shared/security/page-security';
import type { WebEnv } from './shared/security/web-env';

/**
 * Per-request security (D58): a fresh CSP nonce for every page (Next puts it on its own scripts and styles), HSTS when
 * served over HTTPS, and a 404 for files a production server never hands out. `/api/*` is not seen here: the
 * forwarder route streams it to the API without buffering the body.
 */
export function proxy(request: NextRequest): NextResponse {
  const env: WebEnv = {
    NODE_ENV: process.env.NODE_ENV,
    // NEXT_PUBLIC_* as built (inlined), so the proxy agrees with the browser bundle.
    NEXT_PUBLIC_API_MODE: process.env.NEXT_PUBLIC_API_MODE,
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
    WEB_ENFORCE_HTTPS: process.env.WEB_ENFORCE_HTTPS,
  };
  if (decideRequest(request.nextUrl.pathname, env) === 'not-found') {
    return new NextResponse(null, { status: 404 });
  }
  const security = pageSecurityHeaders(createNonce(), env);
  const requestHeaders = new Headers(request.headers);
  // Next reads the nonce from the request's CSP header while it renders the page.
  requestHeaders.set('Content-Security-Policy', security['Content-Security-Policy'] ?? '');
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  for (const [key, value] of Object.entries(security)) response.headers.set(key, value);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages and public files; not the API (streamed by its route), not the hashed build assets, not prefetches.
      source: '/((?!api/|_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
    // Source maps of the build assets (404 in production).
    '/_next/static/(.*\\.map)',
  ],
};
