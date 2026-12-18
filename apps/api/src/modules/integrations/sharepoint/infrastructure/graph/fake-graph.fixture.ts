import { GRAPH_ROOT, type FetchLike } from './graph-http';

interface FakeItem {
  id: string;
  name: string;
  parent: string;
  bytes: Uint8Array;
  version: number;
  modified: string;
  deleted: boolean;
}

interface Change {
  seq: number;
  id: string;
}

/** The watched folders of the fake site: one per log type (D41 adds As Built). */
type FakeFolder = 'SD' | 'MS' | 'AB';

const SITE_ID = 'contoso.sharepoint.com,site-1,web-1';
const DRIVE_ID = 'drive-1';
const PAGE_SIZE = 3;

/**
 * A fake Microsoft tenant for tests (the real site arrives later): the Entra token endpoints (client credentials,
 * refresh token, device code) and the Graph calls the adapter makes (site, drive, folder, delta with paging, children,
 * content). Files live in memory; `put` and `remove` feed the delta log. Nothing here talks to the network.
 */
export class FakeGraphTenant {
  readonly tenantId = 'tenant-1';
  readonly clientId = 'client-1';
  readonly siteUrl = 'https://contoso.sharepoint.com/sites/Projects';
  readonly folderPaths = { SD: 'Submittals/Shop Drawings', MS: 'Submittals/Materials', AB: 'Submittals/As Built' } as const;
  /** Every URL requested, in order (secrets are in headers and bodies, never in URLs). */
  readonly requests: string[] = [];
  private readonly items = new Map<string, FakeItem>();
  private readonly log: Change[] = [];
  private seq = 0;
  private nextId = 1;
  private validRefresh = new Set<string>(['refresh-0']);
  private refreshCounter = 0;
  private deviceApproved = false;
  private failures: { status: number; remaining: number; retryAfter: string | null } | null = null;
  /** Access tokens issued: the Graph side accepts only these. */
  private readonly accessTokens = new Set<string>();
  tokenRequests = 0;

  readonly fetch: FetchLike = (input, init) => Promise.resolve(this.handle(String(input), init));

  /** Adds a file, or saves a new version (new eTag, new last-saved time) when the name exists in that folder. */
  put(folder: FakeFolder, name: string, bytes: Uint8Array, modified = new Date().toISOString()): string {
    const parent = this.folderId(folder);
    const existing = [...this.items.values()].find((i) => i.parent === parent && i.name === name && !i.deleted);
    const item = existing ?? { id: `item-${this.nextId++}`, name, parent, bytes, version: 0, modified, deleted: false };
    item.bytes = bytes;
    item.version += 1;
    item.modified = modified;
    this.items.set(item.id, item);
    this.log.push({ seq: ++this.seq, id: item.id });
    return item.id;
  }

  remove(id: string): void {
    const item = this.items.get(id);
    if (item === undefined) return;
    item.deleted = true;
    this.log.push({ seq: ++this.seq, id });
  }

  /** Somebody moves the file to another watched folder, or elsewhere in the library (`null`); it keeps its id. */
  move(id: string, folder: FakeFolder | null): void {
    const item = this.items.get(id);
    if (item === undefined) return;
    item.parent = folder === null ? 'folder-elsewhere' : this.folderId(folder);
    item.version += 1;
    this.log.push({ seq: ++this.seq, id });
  }

  /** The next `count` Graph requests fail with `status` (429 / 503 for retry tests). */
  failNext(status: number, count: number, retryAfter: string | null = '0'): void {
    this.failures = { status, remaining: count, retryAfter };
  }

  /** Graph forgets every delta link it gave so far. */
  expireDeltaLinks(status = 410, code = 'resyncRequired'): void {
    this.expired = { upTo: this.seq, status, code };
    this.seq += 1;
  }

  /** The signed-in admin finishes the device-code page. */
  approveDeviceCode(): void {
    this.deviceApproved = true;
  }

  /** Revokes every refresh token (password change, admin consent removed). */
  revokeRefreshTokens(): void {
    this.validRefresh = new Set();
  }

  folderId(folder: FakeFolder): string {
    return `folder-${folder.toLowerCase()}`;
  }

  private handle(url: string, init?: RequestInit): Response {
    if (url.startsWith('https://login.microsoftonline.com/')) return this.entra(url, String(init?.body ?? ''));
    if (!url.startsWith(GRAPH_ROOT)) return json(404, {});
    this.requests.push(url.slice(GRAPH_ROOT.length));
    const headers = new Headers(init?.headers);
    const bearer = headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
    if (!this.accessTokens.has(bearer)) return json(401, { error: 'InvalidAuthenticationToken' });
    if (this.failures !== null && this.failures.remaining > 0) {
      this.failures.remaining -= 1;
      return json(this.failures.status, {}, this.failures.retryAfter === null ? {} : { 'retry-after': this.failures.retryAfter });
    }
    return this.graph(url.slice(GRAPH_ROOT.length));
  }

  private entra(url: string, body: string): Response {
    const fields = new URLSearchParams(body);
    if (url.endsWith('/devicecode')) {
      return json(200, { device_code: 'dev-1', user_code: 'ABCD1234', verification_uri: 'https://microsoft.com/devicelogin', expires_in: 900, interval: 5 });
    }
    this.tokenRequests += 1;
    const grant = fields.get('grant_type');
    if (grant === 'client_credentials') return json(200, { access_token: this.issue(), expires_in: 3600 });
    if (grant === 'refresh_token') return this.refresh(fields.get('refresh_token') ?? '');
    if (grant === 'urn:ietf:params:oauth:grant-type:device_code') {
      if (!this.deviceApproved) return json(400, { error: 'authorization_pending' });
      return json(200, { access_token: this.issue(), expires_in: 3600, refresh_token: this.newRefresh() });
    }
    return json(400, { error: 'unsupported_grant_type' });
  }

  private refresh(token: string): Response {
    if (!this.validRefresh.has(token)) return json(400, { error: 'invalid_grant' });
    this.validRefresh.delete(token);
    return json(200, { access_token: this.issue(), expires_in: 3600, refresh_token: this.newRefresh() });
  }

  private issue(): string {
    const token = `access-${this.accessTokens.size + 1}`;
    this.accessTokens.add(token);
    return token;
  }

  private newRefresh(): string {
    const token = `refresh-${++this.refreshCounter}`;
    this.validRefresh.add(token);
    return token;
  }

  private expired: { upTo: number; status: number; code: string } | null = null;

  private graph(path: string): Response {
    const [route = '', query = ''] = path.split('?');
    if (route === '/sites/contoso.sharepoint.com:/sites/Projects') return json(200, { id: SITE_ID });
    if (route === `/sites/${SITE_ID}/drive`) return json(200, { id: DRIVE_ID });
    const folder = (['SD', 'MS', 'AB'] as const).find((f) => route === `/drives/${DRIVE_ID}/root:/${encodePath(this.folderPaths[f])}`);
    if (folder !== undefined) return json(200, { id: this.folderId(folder) });
    if (route === `/drives/${DRIVE_ID}/root/delta`) return this.delta(new URLSearchParams(query));
    const children = /^\/drives\/drive-1\/items\/([^/]+)\/children$/.exec(route);
    if (children?.[1] !== undefined) return this.children(children[1]);
    const content = /^\/drives\/drive-1\/items\/([^/]+)\/content$/.exec(route);
    if (content?.[1] !== undefined) return this.content(decodeURIComponent(content[1]));
    const single = /^\/drives\/drive-1\/items\/([^/]+)$/.exec(route);
    if (single?.[1] !== undefined) return this.single(decodeURIComponent(single[1]));
    return json(404, { error: 'itemNotFound' });
  }

  private delta(query: URLSearchParams): Response {
    const token = query.get('token') ?? '0';
    const base = `${GRAPH_ROOT}/drives/${DRIVE_ID}/root/delta`;
    if (token === 'latest') return json(200, { value: [], '@odata.deltaLink': `${base}?token=${this.seq}` });
    const after = Number(token);
    if (this.expired !== null && after <= this.expired.upTo) return json(this.expired.status, { error: { code: this.expired.code } });
    const latest = new Map<string, FakeItem>();
    for (const change of this.log.filter((c) => c.seq > after)) {
      const item = this.items.get(change.id);
      if (item !== undefined) latest.set(change.id, item);
    }
    const all = [...latest.values()];
    const page = Number(query.get('page') ?? '0');
    const slice = all.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(asDelta);
    const more = (page + 1) * PAGE_SIZE < all.length;
    return json(200, more
      ? { value: slice, '@odata.nextLink': `${base}?token=${token}&page=${page + 1}` }
      : { value: slice, '@odata.deltaLink': `${base}?token=${this.seq}` });
  }

  private children(folderId: string): Response {
    const value = [...this.items.values()].filter((i) => i.parent === folderId && !i.deleted).map(asDelta);
    return json(200, { value });
  }

  private single(id: string): Response {
    const item = this.items.get(id);
    return item === undefined || item.deleted ? json(404, { error: 'itemNotFound' }) : json(200, asDelta(item));
  }

  private content(id: string): Response {
    const item = this.items.get(id);
    if (item === undefined || item.deleted) return json(404, { error: 'itemNotFound' });
    return new Response(Buffer.from(item.bytes), { status: 200 });
  }
}

const encodePath = (path: string): string => path.split('/').map(encodeURIComponent).join('/');

function asDelta(item: FakeItem): Record<string, unknown> {
  return item.deleted
    ? { id: item.id, deleted: { state: 'deleted' } }
    : {
        id: item.id,
        name: item.name,
        eTag: `"etag-${item.id}-${item.version}"`,
        lastModifiedDateTime: item.modified,
        size: item.bytes.byteLength,
        file: { mimeType: 'application/octet-stream' },
        parentReference: { id: item.parent, driveId: DRIVE_ID },
      };
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}
