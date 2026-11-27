/**
 * Liveness of the web container (D58, the Azure Container Apps probe): answers without calling the API, so a slow or
 * restarting API never makes the platform restart the web server too. The API has its own /api/health.
 */
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json({ status: 'ok' }, { headers: { 'cache-control': 'no-store' } });
}
