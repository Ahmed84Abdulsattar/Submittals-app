/**
 * Content Security Policy of every page (D58 hardening). Pure and dependency-free: `src/proxy.ts` builds one per request
 * with a fresh nonce; Next reads the nonce from the request's CSP header and puts it on its own scripts and styles.
 *
 * Production: no 'unsafe-eval', no inline script without the nonce ('strict-dynamic' lets the nonce'd runtime load the
 * page chunks). Styles: <style> / <link> need 'self' or the nonce; only `style=""` attributes (React style props, chart
 * sizing) are allowed inline, through `style-src-attr`. Development adds what React's debugging and the dev server need.
 */
export interface CspOptions {
  /** Base64 nonce of this response. */
  nonce: string;
  /** `next dev`: React needs eval for its error stacks; the dev overlay injects styles without a nonce. */
  development: boolean;
  /** Served over HTTPS (WEB_ENFORCE_HTTPS): subresources asked over http are upgraded. */
  upgradeInsecureRequests: boolean;
  /** Extra origins the browser may call (an absolute NEXT_PUBLIC_API_BASE_URL); same-origin `/api` needs none. */
  connectOrigins?: readonly string[];
}

export function buildCsp({ nonce, development, upgradeInsecureRequests, connectOrigins = [] }: CspOptions): string {
  const directives: [string, ...string[]][] = [
    ['default-src', "'self'"],
    ['script-src', "'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(development ? ["'unsafe-eval'"] : [])],
    ['style-src', "'self'", ...(development ? ["'unsafe-inline'"] : [`'nonce-${nonce}'`])],
    ['style-src-attr', "'unsafe-inline'"],
    // blob: = the photo preview before upload; data: = small inline images of the UI kit.
    ['img-src', "'self'", 'blob:', 'data:'],
    ['font-src', "'self'"],
    ['connect-src', "'self'", ...connectOrigins],
    // The mock API's service worker (mock builds only) is a same-origin script.
    ['worker-src', "'self'"],
    ['manifest-src', "'self'"],
    ['frame-src', "'none'"],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['frame-ancestors', "'none'"],
  ];
  if (upgradeInsecureRequests) directives.push(['upgrade-insecure-requests']);
  return directives.map((parts) => parts.join(' ')).join('; ');
}

/** A fresh, unguessable nonce (128 bits, base64) from the Web Crypto API (available in Node and in the browser). */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
