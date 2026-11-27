import { handleApiRequest } from '@/shared/api/server/api-route';

/** Same-origin `/api/*`, forwarded to the NestJS API at run time (API_PROXY_TARGET, D58). */
export const dynamic = 'force-dynamic';

function handle(request: Request): Promise<Response> {
  return handleApiRequest(request, {
    NODE_ENV: process.env.NODE_ENV,
    // As built (inlined): the browser bundle and this route agree on the mode.
    NEXT_PUBLIC_API_MODE: process.env.NEXT_PUBLIC_API_MODE,
    API_PROXY_TARGET: process.env.API_PROXY_TARGET,
  });
}

export const GET = handle;
export const HEAD = handle;
export const OPTIONS = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
