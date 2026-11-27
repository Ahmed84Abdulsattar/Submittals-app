import { createHmac } from 'node:crypto';
import type { StoragePort } from '../application/storage-port';
import { storageKeySegments } from './storage-key';

/** The part of `fetch` the adapter uses (injected in tests). */
export type BlobFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: Uint8Array },
) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>;

export interface AzureBlobOptions {
  readonly connectionString: string;
  readonly container: string;
  readonly fetch?: BlobFetch;
  readonly now?: () => Date;
}

interface Account {
  readonly name: string;
  readonly key: Buffer;
  readonly endpoint: string;
}

const API_VERSION = '2021-08-06';

/** `AccountName=..;AccountKey=..;(BlobEndpoint=..|EndpointSuffix=..)` of an Azure Storage connection string. */
export function parseConnectionString(connectionString: string): Account {
  const parts = new Map<string, string>();
  for (const pair of connectionString.split(';')) {
    const at = pair.indexOf('=');
    if (at > 0) parts.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
  }
  const name = parts.get('AccountName');
  const key = parts.get('AccountKey');
  if (name === undefined || key === undefined)
    throw new TypeError('AZURE_STORAGE_CONNECTION_STRING needs AccountName and AccountKey');
  const protocol = parts.get('DefaultEndpointsProtocol') ?? 'https';
  const suffix = parts.get('EndpointSuffix') ?? 'core.windows.net';
  const endpoint = (parts.get('BlobEndpoint') ?? `${protocol}://${name}.blob.${suffix}`).replace(
    /\/+$/,
    '',
  );
  return { name, key: Buffer.from(key, 'base64'), endpoint };
}

/**
 * `STORAGE_DRIVER=azure-blob`: a container of an Azure Storage account, talked to over its REST API with Shared Key
 * authorisation (outbound HTTPS to the storage endpoint only, ADR-0002). No Azure SDK is needed for put / get / delete,
 * and the container must exist. Keys are validated like the local adapter's.
 */
export class AzureBlobStorageAdapter implements StoragePort {
  private readonly account: Account;
  private readonly container: string;
  private readonly send: BlobFetch;
  private readonly now: () => Date;

  constructor(options: AzureBlobOptions) {
    this.account = parseConnectionString(options.connectionString);
    this.container = options.container;
    // eslint-disable-next-line no-restricted-properties -- ADR-0002: this adapter is the one outbound call to Azure Storage
    this.send = options.fetch ?? ((url, init) => globalThis.fetch(url, init));
    this.now = options.now ?? (() => new Date());
  }

  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    const response = await this.request('PUT', key, {
      body: bytes,
      contentType,
      extra: { 'x-ms-blob-type': 'BlockBlob' },
    });
    if (!response.ok) throw new Error(`Azure Blob put failed (${response.status})`);
  }

  async get(key: string): Promise<Uint8Array | null> {
    const response = await this.request('GET', key);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Azure Blob get failed (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }

  async delete(key: string): Promise<void> {
    const response = await this.request('DELETE', key);
    if (!response.ok && response.status !== 404)
      throw new Error(`Azure Blob delete failed (${response.status})`);
  }

  async exists(key: string): Promise<boolean> {
    const response = await this.request('HEAD', key);
    if (response.status === 404) return false;
    if (!response.ok) throw new Error(`Azure Blob exists failed (${response.status})`);
    return true;
  }

  private request(
    method: string,
    key: string,
    options: { body?: Uint8Array; contentType?: string; extra?: Record<string, string> } = {},
  ) {
    const url = new URL(
      `${this.account.endpoint}/${this.container}/${storageKeySegments(key).join('/')}`,
    );
    const xHeaders: Record<string, string> = {
      ...options.extra,
      'x-ms-date': this.now().toUTCString(),
      'x-ms-version': API_VERSION,
    };
    const length = options.body === undefined ? 0 : options.body.byteLength;
    const headers: Record<string, string> = { ...xHeaders };
    if (options.contentType !== undefined) headers['content-type'] = options.contentType;
    if (method === 'PUT') headers['content-length'] = String(length);
    headers['authorization'] = this.authorization(method, url, xHeaders, {
      length,
      contentType: options.contentType ?? '',
    });
    return this.send(url.toString(), {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: options.body }),
    });
  }

  /** `SharedKey account:signature` over the canonical request (Azure Storage Shared Key, blob service). */
  private authorization(
    method: string,
    url: URL,
    xHeaders: Record<string, string>,
    body: { length: number; contentType: string },
  ): string {
    const canonicalHeaders = Object.entries(xHeaders)
      .map(([name, value]) => [name.toLowerCase(), value.trim()] as const)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, value]) => `${name}:${value}\n`)
      .join('');
    const toSign = [
      method,
      '', // Content-Encoding
      '', // Content-Language
      body.length > 0 ? String(body.length) : '', // Content-Length (empty when zero)
      '', // Content-MD5
      body.contentType,
      '', // Date (x-ms-date is used)
      '', // If-Modified-Since
      '', // If-Match
      '', // If-None-Match
      '', // If-Unmodified-Since
      '', // Range
      `${canonicalHeaders}/${this.account.name}${url.pathname}`,
    ].join('\n');
    const signature = createHmac('sha256', this.account.key).update(toSign, 'utf8').digest('base64');
    return `SharedKey ${this.account.name}:${signature}`;
  }
}
