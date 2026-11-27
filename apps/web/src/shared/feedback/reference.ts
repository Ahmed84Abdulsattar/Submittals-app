/**
 * The reference a user can quote when a page fails. An API answer carries its `x-request-id`; a server render error
 * carries Next's `digest` (the same id is in the server log); an error in the browser gets a short random one, logged in the browser console next to the error. The page
 * shows the reference only, never the message or a stack trace.
 */
export function referenceOf(error: unknown): string {
  // An API failure: the API's x-request-id (also in the API log).
  if (typeof error === 'object' && error !== null && 'requestId' in error) {
    const { requestId } = error as { requestId?: unknown };
    if (typeof requestId === 'string' && requestId !== '') return requestId;
  }
  if (typeof error === 'object' && error !== null && 'digest' in error) {
    const { digest } = error as { digest?: unknown };
    if (typeof digest === 'string' && digest !== '') return digest;
  }
  return `web-${crypto.randomUUID().slice(0, 8)}`;
}
