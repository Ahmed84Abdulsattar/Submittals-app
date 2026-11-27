// Plain-fetch client of the API for the harness (setup, discovery, seeding): sign-in with the session + CSRF cookies
// carried by hand (production names them `__Host-innovo_session` / `__Host-innovo_csrf`), JSON calls and multipart uploads.
// The measured load itself goes through autocannon (lib/bench.mjs) with the headers built here.
import { randomBytes } from 'node:crypto';

function cookiesOf(response) {
  const jar = {};
  for (const line of response.headers.getSetCookie()) {
    const [pair] = line.split(';');
    const index = pair.indexOf('=');
    if (index > 0) jar[pair.slice(0, index)] = decodeURIComponent(pair.slice(index + 1));
  }
  return jar;
}

export class ApiError extends Error {
  constructor(method, path, status, body) {
    super(`${method} ${path} -> ${status} ${body.slice(0, 300)}`);
    this.status = status;
  }
}

/** One signed-in session: `headers` make a request count as this user (cookie + CSRF header for writes). */
export class Session {
  constructor(baseUrl, cookies, me) {
    this.baseUrl = baseUrl;
    this.me = me;
    const csrf = Object.entries(cookies).find(([name]) => name.endsWith('innovo_csrf'))?.[1] ?? '';
    this.cookie = Object.entries(cookies).map(([n, v]) => `${n}=${encodeURIComponent(v)}`).join('; ');
    this.headers = { cookie: this.cookie, 'x-csrf-token': csrf };
  }

  async call(method, path, json) {
    return request(this.baseUrl, method, path, this.headers, json);
  }

  get(path) {
    return this.call('GET', path);
  }

  post(path, json) {
    return this.call('POST', path, json);
  }

  /** multipart/form-data with one file field `file` (and optional text fields). */
  async upload(path, fileName, bytes, fields = {}) {
    const { body, contentType } = multipart(fileName, bytes, fields);
    const response = await fetch(`${this.baseUrl}${path}`, { method: 'POST', headers: { ...this.headers, 'content-type': contentType }, body });
    const text = await response.text();
    if (!response.ok) throw new ApiError('POST', path, response.status, text);
    return text === '' ? undefined : JSON.parse(text);
  }
}

export async function request(baseUrl, method, path, headers = {}, json) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { accept: 'application/json', ...(json === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  const text = await response.text();
  if (!response.ok) throw new ApiError(method, path, response.status, text);
  return text === '' ? undefined : JSON.parse(text);
}

async function rawLogin(baseUrl, email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const text = await response.text();
  if (!response.ok) throw new ApiError('POST', '/api/auth/login', response.status, text);
  return new Session(`${baseUrl}/api`, cookiesOf(response), JSON.parse(text));
}

/** Signs in; when the password is temporary, changes it to `next` and signs in again (ADR-0013 first sign-in). */
export async function login(baseUrl, email, password, next) {
  const first = await rawLogin(baseUrl, email, password);
  if (!first.me.mustChangePassword) return first;
  if (next === undefined) throw new Error(`${email} must change the temporary password first`);
  await first.post('/auth/change-password', { currentPassword: password, newPassword: next });
  return rawLogin(baseUrl, email, next);
}

/** A password that meets the D61 rule (12+, letter, digit, special, not common, not the e-mail name). Throw-away data only. */
export const strongPassword = () => `Pf${randomBytes(12).toString('base64url')}#7q`;

export function multipart(fileName, bytes, fields = {}) {
  const boundary = `----perf${randomBytes(12).toString('hex')}`;
  const parts = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  }
  parts.push(Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\n` +
      'Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n\r\n',
  ));
  parts.push(Buffer.from(bytes));
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}
