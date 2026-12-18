import type { NextConfig } from 'next';
import { PHASE_PRODUCTION_BUILD } from 'next/constants';
import { PAGE_HEADERS_SOURCE, STATIC_SECURITY_HEADERS } from './src/shared/security/headers';
import { assertBuildConfig } from './src/shared/security/web-env';

/**
 * The browser calls the same origin `/api`; the route `src/app/api/[...path]` streams it to the NestJS API at
 * API_PROXY_TARGET, read at run time (one image for every environment).
 */
const config: NextConfig = {
  // Self-contained server bundle for the Docker image (ADR-0002).
  output: 'standalone',
  reactStrictMode: true,
  devIndicators: false,
  poweredByHeader: false,
  // No public source maps (D58). Server stack traces stay in the server logs.
  productionBrowserSourceMaps: false,
  // Workspace packages ship as TypeScript source (ADR-0003); Next compiles them.
  transpilePackages: ['@innovo/contracts', '@innovo/domain', '@innovo/importer', '@innovo/ui'],
  // D52: pages import everything from the '@innovo/ui' barrel; load only the modules a page uses (the charts and
  // recharts stay off pages without a chart, /login included). packages/ui also declares itself side-effect free.
  experimental: { optimizePackageImports: ['@innovo/ui'] },
  async headers() {
    // Pages and static assets, not /api (the API sends its own); the CSP (per-request nonce) and HSTS: src/proxy.ts.
    return [{ source: PAGE_HEADERS_SOURCE, headers: [...STATIC_SECURITY_HEADERS] }];
  },
};

/** `next build` itself: `next typegen` (pnpm typecheck) loads the config in the same phase and must not be stopped. */
const isNextBuild = (phase: string): boolean => phase === PHASE_PRODUCTION_BUILD && process.argv.includes('build');

export default function nextConfig(phase: string): NextConfig {
  if (isNextBuild(phase)) assertBuildConfig(process.env);
  return config;
}
