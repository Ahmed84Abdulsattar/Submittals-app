import { apiProxyTarget, type WebEnv } from '../../security/web-env';
import { forwardToApi, problemResponse, type Fetcher } from './forward-to-api';

/**
 * The `/api/[...path]` route handler: live builds forward to the API; a mock build has no server API (the mock service
 * worker answers in the browser), so a request reaching the server is a 404.
 */
export function handleApiRequest(request: Request, env: WebEnv, fetcher?: Fetcher): Promise<Response> {
  if (env.NEXT_PUBLIC_API_MODE !== 'live') {
    return Promise.resolve(problemResponse(404, 'Not found', 'This build has no server API.'));
  }
  let target: URL;
  try {
    target = apiProxyTarget(env);
  } catch (error) {
    // Logged on the server only; the browser gets the same answer as an unreachable API.
    console.error(error);
    return Promise.resolve(problemResponse(502, 'Server unavailable', 'The Submittals server is not configured.'));
  }
  return forwardToApi(request, target, fetcher);
}
