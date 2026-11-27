/**
 * Security headers that never change per request (D58). `next.config.ts` sends them on every response, static assets
 * included; the per-request ones (CSP with its nonce, HSTS behind WEB_ENFORCE_HTTPS) come from `src/proxy.ts`.
 * Pure and dependency-free: next.config.ts imports this file directly.
 */
export interface HeaderPair {
  key: string;
  value: string;
}

/** Browser features the app never uses: denied for the page and every frame. */
const DENIED_FEATURES = [
  'accelerometer',
  'autoplay',
  'bluetooth',
  'browsing-topics',
  'camera',
  'display-capture',
  'geolocation',
  'gyroscope',
  'hid',
  'magnetometer',
  'microphone',
  'midi',
  'payment',
  'publickey-credentials-get',
  'serial',
  'usb',
  'xr-spatial-tracking',
];

export const PERMISSIONS_POLICY = DENIED_FEATURES.map((feature) => `${feature}=()`).join(', ');

/** One year, sub-domains included (no preload: that is a decision for the company domain, not this app). */
export const HSTS_VALUE = 'max-age=31536000; includeSubDomains';

export const STATIC_SECURITY_HEADERS: readonly HeaderPair[] = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: PERMISSIONS_POLICY },
  // Legacy twin of CSP frame-ancestors 'none' for older embedders.
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
];

/**
 * Paths the static headers go on: everything but `/api/*` (security review F2). API answers keep only the API's own headers
 * (its Referrer-Policy no-referrer, its CSP), never a second, conflicting set from the web server.
 */
export const PAGE_HEADERS_SOURCE = '/((?!api/).*)';
