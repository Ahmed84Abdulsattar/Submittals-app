import type { INestApplication } from '@nestjs/common';
import request, { type Response } from 'supertest';

/** One reply of the API under attack: status, raw text (every assertion greps it), parsed JSON and the time taken. */
export interface Hit {
  readonly status: number;
  readonly text: string;
  readonly json: unknown;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  readonly setCookies: readonly string[];
  readonly bytes: Buffer;
  readonly ms: number;
}

export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface FilePart {
  readonly field?: string;
  readonly name: string;
  readonly bytes: Buffer | Uint8Array;
  readonly type?: string;
}

export interface SendOptions {
  /** JSON body (ignored when `files` is set). */
  readonly body?: unknown;
  /** Multipart parts and text fields. */
  readonly files?: readonly FilePart[];
  readonly fields?: Readonly<Record<string, string>>;
  readonly headers?: Readonly<Record<string, string>>;
  /** `undefined`: echo the CSRF cookie like the web client; `null`: send none; a string: send that value. */
  readonly csrf?: string | null;
  /** Send no cookies at all (an anonymous caller that still keeps this client's jar for later). */
  readonly anonymous?: boolean;
}

type Server = ReturnType<INestApplication['getHttpServer']>;

/** Collects the raw body so JSON, files and HTML all arrive as a Buffer. */
function binary(res: Response, done: (error: Error | null, body: Buffer) => void): void {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
}

function parseJson(text: string, type: string): unknown {
  if (!type.includes('json') || text === '') return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * A browser (or an attacker's script) against the API in-process: keeps the session and CSRF cookies, echoes the CSRF
 * token on writes unless told otherwise, speaks JSON and multipart, and times every request.
 */
export class AttackClient {
  readonly cookies = new Map<string, string>();

  constructor(
    private readonly server: Server,
    readonly label: string,
  ) {}

  /** `path` is relative to `/api` and already URL-encoded (query string included). */
  async send(method: Method, path: string, options: SendOptions = {}): Promise<Hit> {
    const req = request(this.server)[method](`/api${path}`).buffer(true).parse(binary);
    if (options.anonymous !== true) this.applyCookies(req, method, options.csrf);
    for (const [name, value] of Object.entries(options.headers ?? {})) void req.set(name, value);
    if (options.files !== undefined) {
      for (const file of options.files)
        void req.attach(file.field ?? 'file', Buffer.from(file.bytes), { filename: file.name, contentType: file.type ?? 'application/octet-stream' });
      for (const [name, value] of Object.entries(options.fields ?? {})) void req.field(name, value);
    } else if (options.body !== undefined) void req.send(options.body as object);
    const started = performance.now();
    const res = await req;
    const ms = performance.now() - started;
    const setCookies = (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
    if (options.anonymous !== true) this.capture(setCookies);
    const bytes = Buffer.isBuffer(res.body) ? res.body : Buffer.alloc(0);
    const text = bytes.toString('utf8');
    const type = String(res.headers['content-type'] ?? '');
    return { status: res.status, text, json: parseJson(text, type), headers: res.headers, setCookies, bytes, ms };
  }

  get = (path: string, options?: SendOptions) => this.send('get', path, options);
  post = (path: string, body: unknown = {}, options?: SendOptions) => this.send('post', path, { ...options, body });
  patch = (path: string, body: unknown, options?: SendOptions) => this.send('patch', path, { ...options, body });
  put = (path: string, body: unknown, options?: SendOptions) => this.send('put', path, { ...options, body });
  del = (path: string, options?: SendOptions) => this.send('delete', path, options);
  upload = (path: string, files: readonly FilePart[], fields?: Record<string, string>) => this.send('post', path, { files, ...(fields ? { fields } : {}) });

  login(email: string, password: string, options?: SendOptions): Promise<Hit> {
    return this.post('/auth/login', { email, password }, options);
  }

  /** A copy with the same cookies: a second tab, or a stolen cookie jar. */
  clone(label = `${this.label}-copy`): AttackClient {
    const copy = new AttackClient(this.server, label);
    for (const [k, v] of this.cookies) copy.cookies.set(k, v);
    return copy;
  }

  private applyCookies(req: request.Test, method: Method, csrfOption: string | null | undefined): void {
    const cookie = [...this.cookies].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
    if (cookie !== '') void req.set('Cookie', cookie);
    const csrf = csrfOption === undefined ? this.cookies.get('innovo_csrf') : csrfOption;
    if (method !== 'get' && csrf !== undefined && csrf !== null) void req.set('x-csrf-token', csrf);
  }

  private capture(lines: readonly string[]): void {
    for (const line of lines) {
      const [pair = ''] = line.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index).trim();
      const value = decodeURIComponent(pair.slice(index + 1).trim());
      if (value === '' || /max-age=0|expires=thu, 01 jan 1970/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
}
