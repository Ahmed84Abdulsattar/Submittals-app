import type { ChangePassword, CreatedUser, Login, Me } from '@innovo/contracts';
import { CSRF_COOKIE, CSRF_COOKIE_SECURE } from '../http-transport';

/**
 * Signs the four contract roles in against a real API with plain `fetch` (no browser, so cookies are carried by hand).
 * Used by the live contract run only; the web app itself signs in through the ApiClient and the browser's cookie jar.
 */

export interface LiveSession {
  /** Headers that make the API treat a request as this user: the session cookie plus the CSRF header. */
  readonly headers: Readonly<Record<string, string>>;
  readonly me: Me;
}

interface Answer<T> {
  readonly body: T;
  readonly cookies: Readonly<Record<string, string>>;
}

function cookiesOf(response: Response): Record<string, string> {
  const jar: Record<string, string> = {};
  for (const line of response.headers.getSetCookie()) {
    const [pair] = line.split(';');
    const index = pair?.indexOf('=') ?? -1;
    if (pair !== undefined && index > 0)
      jar[pair.slice(0, index)] = decodeURIComponent(pair.slice(index + 1));
  }
  return jar;
}

async function call<T>(
  baseUrl: string,
  method: string,
  path: string,
  headers: Record<string, string>,
  json?: unknown,
): Promise<Answer<T>> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      accept: 'application/json',
      ...(json === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  if (!response.ok)
    throw new Error(`${method} ${path} -> ${response.status} ${await response.text()}`);
  const text = await response.text();
  return { body: (text === '' ? undefined : JSON.parse(text)) as T, cookies: cookiesOf(response) };
}

const sessionHeaders = (cookies: Record<string, string>): Record<string, string> => ({
  cookie: Object.entries(cookies)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join('; '),
  'x-csrf-token': cookies[CSRF_COOKIE_SECURE] ?? cookies[CSRF_COOKIE] ?? '',
});

/** Logs in; when the account must change its temporary password, sets `password` and logs in again. */
export async function loginAs(
  baseUrl: string,
  email: string,
  password: string,
  next: string,
): Promise<LiveSession> {
  const first = await call<Me>(baseUrl, 'POST', '/auth/login', {}, {
    email,
    password,
  } satisfies Login);
  if (!first.body.mustChangePassword)
    return { headers: sessionHeaders(first.cookies), me: first.body };
  const change: ChangePassword = { currentPassword: password, newPassword: next };
  await call<undefined>(
    baseUrl,
    'POST',
    '/auth/change-password',
    sessionHeaders(first.cookies),
    change,
  );
  const again = await call<Me>(baseUrl, 'POST', '/auth/login', {}, {
    email,
    password: next,
  } satisfies Login);
  return { headers: sessionHeaders(again.cookies), me: again.body };
}

/** The admin creates an account; the temporary password of the answer is changed to `password` on first login. */
export async function createAccount(
  baseUrl: string,
  admin: LiveSession,
  input: { email: string; name: string; role: string },
  password: string,
): Promise<LiveSession> {
  const created = await call<CreatedUser>(baseUrl, 'POST', '/users', admin.headers, {
    ...input,
    projectIds: [],
  });
  return loginAs(baseUrl, input.email, created.body.temporaryPassword, password);
}

/**
 * A `fetch` with a cookie jar, like a browser: it stores the cookies the API sets and sends them back, echoing the CSRF
 * cookie in `x-csrf-token` on writes (what the web app's transport does with `document.cookie`).
 */
export function cookieJarFetch(): typeof fetch {
  const jar = new Map<string, string>();
  return async (input, init) => {
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    if (jar.size > 0) {
      const csrf = jar.get(CSRF_COOKIE_SECURE) ?? jar.get(CSRF_COOKIE);
      for (const [name, value] of Object.entries(sessionHeaders(Object.fromEntries(jar))))
        headers.set(name, value);
      if (['GET', 'HEAD', 'OPTIONS'].includes(method) || csrf === undefined)
        headers.delete('x-csrf-token');
    }
    const response = await fetch(input, { ...init, headers });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const index = pair?.indexOf('=') ?? -1;
      if (pair === undefined || index <= 0) continue;
      const name = pair.slice(0, index);
      const value = decodeURIComponent(pair.slice(index + 1));
      if (value === '' || /max-age=0|expires=thu, 01 jan 1970/i.test(line)) jar.delete(name);
      else jar.set(name, value);
    }
    return response;
  };
}
