import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AzureBlobStorageAdapter,
  parseConnectionString,
  type BlobFetch,
} from './azure-blob-storage.adapter';
import { InvalidStorageKeyError } from './storage-key';

const KEY = Buffer.from('super-secret-account-key').toString('base64');
const CONNECTION = `DefaultEndpointsProtocol=https;AccountName=acme;AccountKey=${KEY};EndpointSuffix=core.windows.net`;
const NOW = new Date('2026-11-17T08:00:00Z');

interface Sent {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: Uint8Array;
}

function adapterWith(status: number, payload = new Uint8Array()) {
  const sent: Sent[] = [];
  const fetch: BlobFetch = (url, init) => {
    sent.push({ url, ...init });
    return Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      arrayBuffer: () => Promise.resolve(payload.buffer.slice(0) as ArrayBuffer),
    });
  };
  const adapter = new AzureBlobStorageAdapter({
    connectionString: CONNECTION,
    container: 'files',
    fetch,
    now: () => NOW,
  });
  return { adapter, sent };
}

describe('parseConnectionString', () => {
  it('reads the account, the decoded key and the default endpoint', () => {
    const account = parseConnectionString(CONNECTION);
    expect(account.name).toBe('acme');
    expect(account.endpoint).toBe('https://acme.blob.core.windows.net');
    expect(account.key.toString()).toBe('super-secret-account-key');
  });

  it('prefers an explicit BlobEndpoint (Azurite) and keeps `=` padding of the key', () => {
    const account = parseConnectionString(
      `AccountName=dev;AccountKey=${KEY}==;BlobEndpoint=http://127.0.0.1:10000/dev/`,
    );
    expect(account.endpoint).toBe('http://127.0.0.1:10000/dev');
  });

  it('needs the account name and key', () => {
    expect(() => parseConnectionString('AccountName=x')).toThrow(TypeError);
  });
});

describe('AzureBlobStorageAdapter', () => {
  it('puts a block blob with a Shared Key signature over the canonical request', async () => {
    const { adapter, sent } = adapterWith(201);
    await adapter.put('attachments/p1/a1', new Uint8Array([1, 2, 3]), 'application/pdf');
    const request = sent[0];
    expect(request?.url).toBe('https://acme.blob.core.windows.net/files/attachments/p1/a1');
    expect(request?.method).toBe('PUT');
    expect(request?.headers['x-ms-blob-type']).toBe('BlockBlob');
    expect(request?.headers['content-length']).toBe('3');
    const toSign = [
      'PUT', '', '', '3', '', 'application/pdf', '', '', '', '', '', '',
      `x-ms-blob-type:BlockBlob\nx-ms-date:${NOW.toUTCString()}\nx-ms-version:2021-08-06\n/acme/files/attachments/p1/a1`,
    ].join('\n');
    const signature = createHmac('sha256', Buffer.from(KEY, 'base64')).update(toSign).digest('base64');
    expect(request?.headers['authorization']).toBe(`SharedKey acme:${signature}`);
  });

  it('reads a blob and maps 404 to null', async () => {
    const found = adapterWith(200, new Uint8Array([7, 8]));
    expect(Array.from((await found.adapter.get('a/b')) ?? [])).toEqual([7, 8]);
    expect(await adapterWith(404).adapter.get('a/b')).toBeNull();
  });

  it('exists and delete treat 404 as absent, other failures as errors', async () => {
    expect(await adapterWith(404).adapter.exists('a/b')).toBe(false);
    expect(await adapterWith(200).adapter.exists('a/b')).toBe(true);
    await expect(adapterWith(404).adapter.delete('a/b')).resolves.toBeUndefined();
    await expect(adapterWith(403).adapter.delete('a/b')).rejects.toThrow('403');
    await expect(adapterWith(500).adapter.put('a/b', new Uint8Array(), 'text/plain')).rejects.toThrow('500');
  });

  it('refuses an unsafe key before any request is made', async () => {
    const { adapter, sent } = adapterWith(200);
    await expect(adapter.get('../x')).rejects.toBeInstanceOf(InvalidStorageKeyError);
    expect(sent).toHaveLength(0);
  });
});
