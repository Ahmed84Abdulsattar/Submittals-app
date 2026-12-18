import { apiProxyTarget, type WebEnv } from '../../security/web-env';
import { forwardToApi, problemResponse, type Fetcher } from './forward-to-api';

/** The `/api/[...path]` route handler: forwards to the API. */
export function handleApiRequest(request: Request, env: WebEnv, fetcher?: Fetcher): Promise<Response> {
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
