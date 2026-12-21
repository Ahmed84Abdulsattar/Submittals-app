import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { GraphRequestError, SourceFileTooLargeError, WatchedFolderNotFoundError } from '../../domain/errors';
import { MemoryStateStore } from '../memory-state.store';
import { TokenCipher } from '../token-cipher';
import { EntraClient } from './entra-client';
import { FakeGraphTenant } from './fake-graph.fixture';
import { GRAPH_ROOT, GraphHttp } from './graph-http';
import { GraphSourceFilesAdapter } from './graph-source-files.adapter';
import { AppTokenProvider, DelegatedTokenProvider, REFRESH_TOKEN_KEY } from './token-providers';

const bytes = (text: string) => new TextEncoder().encode(text);
const noSleep = () => Promise.resolve();

function setup(folders: { SD: string; MS: string; AB?: string } | null = null) {
  const tenant = new FakeGraphTenant();
  const entra = new EntraClient(tenant.fetch, tenant.tenantId, tenant.clientId, 'secret');
  const http = new GraphHttp(tenant.fetch, new AppTokenProvider(entra), noSleep);
  const adapter = new GraphSourceFilesAdapter({ siteUrl: tenant.siteUrl, folders: folders ?? tenant.folderPaths }, http);
  return { tenant, adapter, entra };
}

describe('GraphSourceFilesAdapter', () => {
  it('lists the files of both folders on the first poll and returns a delta link', async () => {
    const { tenant, adapter } = setup();
    tenant.put('SD', 'i128 SD.xlsx', bytes('sd'), '2026-10-19T08:00:00.000Z');
    tenant.put('MS', 'i128 MS.xlsx', bytes('ms'));
    const first = await adapter.pollChanges(null);
    expect(first.files.map((f) => [f.name, f.logType, f.folderPath]).sort()).toEqual([
      ['i128 MS.xlsx', 'MS', 'Submittals/Materials'],
      ['i128 SD.xlsx', 'SD', 'Submittals/Shop Drawings'],
    ]);
    expect(first.files.find((f) => f.logType === 'SD')?.lastModifiedAt).toBe('2026-10-19T08:00:00.000Z');
    expect(first.nextToken).toContain('/delta?token=');
  });

  it('watches the As Built folder when one is set; without it SD and MS keep working (D41)', async () => {
    const { tenant, adapter } = setup({ SD: 'Submittals/Shop Drawings', MS: 'Submittals/Materials', AB: 'Submittals/As Built' });
    tenant.put('AB', 'i200 AB.xlsx', bytes('ab'));
    tenant.put('SD', 'i200 SD.xlsx', bytes('sd'));
    const first = await adapter.pollChanges(null);
    expect(first.files.map((f) => [f.name, f.logType, f.folderPath]).sort()).toEqual([
      ['i200 AB.xlsx', 'AB', 'Submittals/As Built'],
      ['i200 SD.xlsx', 'SD', 'Submittals/Shop Drawings'],
    ]);
    const { tenant: other, adapter: twoFolders } = setup({ SD: 'Submittals/Shop Drawings', MS: 'Submittals/Materials' });
    other.put('AB', 'ignored.xlsx', bytes('ab'));
    other.put('MS', 'i200 MS.xlsx', bytes('ms'));
    expect((await twoFolders.pollChanges(null)).files.map((f) => f.logType)).toEqual(['MS']);
  });

  it('then reports only what changed: a new version has a new eTag, an unchanged file is not repeated', async () => {
    const { tenant, adapter } = setup();
    tenant.put('SD', 'a.xlsx', bytes('1'));
    const first = await adapter.pollChanges(null);
    expect((await adapter.pollChanges(first.nextToken)).files).toEqual([]);
    tenant.put('SD', 'a.xlsx', bytes('2'));
    const second = await adapter.pollChanges(first.nextToken);
    expect(second.files).toHaveLength(1);
    expect(second.files[0]?.eTag).not.toBe(first.files[0]?.eTag);
  });

  it('does not miss a file saved while the first poll was listing (delta link is taken first)', async () => {
    const { tenant, adapter } = setup();
    const first = await adapter.pollChanges(null);
    tenant.put('MS', 'late.xlsx', bytes('x'));
    expect((await adapter.pollChanges(first.nextToken)).files.map((f) => f.name)).toEqual(['late.xlsx']);
  });

  it.each([[410, 'itemNotFound'], [400, 'resyncRequired']])('lists the folders again when Graph refuses the delta link (%i %s)', async (status, code) => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { tenant, adapter } = setup();
    tenant.put('SD', 'a.xlsx', bytes('1'));
    const { nextToken: old } = await adapter.pollChanges(null);
    tenant.put('MS', 'b.xlsx', bytes('2'));
    tenant.expireDeltaLinks(status, code);
    const again = await adapter.pollChanges(old);
    expect(again.files.map((f) => f.name).sort()).toEqual(['a.xlsx', 'b.xlsx']);
    expect(again.nextToken).not.toBe(old);
    expect(warn).toHaveBeenCalledOnce();
    // The new link works: only later changes are reported.
    tenant.put('SD', 'c.xlsx', bytes('3'));
    expect((await adapter.pollChanges(again.nextToken)).files.map((f) => f.name)).toEqual(['c.xlsx']);
    warn.mockRestore();
  });

  it('a listing (first poll, expired link) is complete, a delta poll is not; a listing that fails gives no answer', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { tenant, adapter } = setup();
    const kept = tenant.put('SD', 'a.xlsx', bytes('1'));
    const first = await adapter.pollChanges(null);
    expect(first).toMatchObject({ complete: true, files: [{ itemId: kept }] });
    expect((await adapter.pollChanges(first.nextToken)).complete).toBeUndefined();
    tenant.remove(kept);
    tenant.expireDeltaLinks();
    // What left while the link was expired is not named, but the listing is complete: the caller can tell.
    expect(await adapter.pollChanges(first.nextToken)).toMatchObject({ complete: true, files: [], goneItemIds: [] });
    tenant.failNext(403, 1);
    await expect(adapter.pollChanges(null)).rejects.toBeInstanceOf(GraphRequestError);
    warn.mockRestore();
  });

  it('any other refusal of the delta link still fails the poll', async () => {
    const { tenant, adapter } = setup();
    const { nextToken } = await adapter.pollChanges(null);
    tenant.expireDeltaLinks(400, 'invalidRequest');
    await expect(adapter.pollChanges(nextToken)).rejects.toMatchObject({ status: 400, graphCode: 'invalidRequest' });
  });

  it('follows delta pages, ignores other folders, non-workbooks and Office lock files, and reports deletions', async () => {
    const { tenant, adapter } = setup();
    const start = (await adapter.pollChanges(null)).nextToken;
    for (let i = 0; i < 5; i += 1) tenant.put('SD', `p${i}.xlsx`, bytes(String(i)));
    const others = [tenant.put('SD', '~$p0.xlsx', bytes('lock')), tenant.put('SD', 'notes.docx', bytes('doc'))];
    const gone = tenant.put('MS', 'old.xlsx', bytes('old'));
    tenant.remove(gone);
    const changes = await adapter.pollChanges(start);
    expect(changes.files.map((f) => f.name).sort()).toEqual(['p0.xlsx', 'p1.xlsx', 'p2.xlsx', 'p3.xlsx', 'p4.xlsx']);
    // Files that never were logs are named too; the app does not know their ids.
    expect([...changes.goneItemIds].sort()).toEqual([...others, gone].sort());
  });

  it('reports a log that was moved out of its folder, and not one moved to another watched folder', async () => {
    const { tenant, adapter } = setup();
    const [a, b] = [tenant.put('SD', 'a.xlsx', bytes('a')), tenant.put('SD', 'b.xlsx', bytes('b'))];
    const start = (await adapter.pollChanges(null)).nextToken;
    tenant.move(a, null);
    tenant.move(b, 'MS');
    const changes = await adapter.pollChanges(start);
    expect(changes.goneItemIds).toEqual([a]);
    expect(changes.files.map((f) => [f.itemId, f.logType])).toEqual([[b, 'MS']]);
  });

  it('describes a file by reference: name, eTag, last-saved time; unknown or deleted gives null', async () => {
    const { tenant, adapter } = setup();
    const id = tenant.put('SD', 'd.xlsx', bytes('1'), '2026-10-19T08:00:00.000Z');
    const described = await adapter.describe(`sp:${id}`);
    expect(described).toMatchObject({ name: 'd.xlsx', logType: 'SD', lastModifiedAt: '2026-10-19T08:00:00.000Z' });
    expect(await adapter.describe('sp:nope')).toBeNull();
    expect(await adapter.describe('upload:x')).toBeNull();
  });

  it('downloads the bytes of a SharePoint reference and refuses other references', async () => {
    const { tenant, adapter } = setup();
    const id = tenant.put('MS', 'm.xlsx', bytes('hello'));
    expect(new TextDecoder().decode(await adapter.download(`sp:${id}`))).toBe('hello');
    await expect(adapter.download('upload:abc')).rejects.toBeInstanceOf(GraphRequestError);
  });

  it('never holds more of a download than allowed, whatever size the server declares', async () => {
    const tokens = { accessToken: () => Promise.resolve('t') };
    let sent = 0;
    const endless = () =>
      new ReadableStream<Uint8Array>({
        pull: (controller) => {
          sent += 1;
          controller.enqueue(new Uint8Array(4));
        },
      });
    const http = (headers: Record<string, string>) => new GraphHttp(() => Promise.resolve(new Response(endless(), { headers })), tokens, noSleep);
    await expect(http({}).bytes(`${GRAPH_ROOT}/x`, 10)).rejects.toBeInstanceOf(SourceFileTooLargeError);
    expect(sent).toBeLessThan(6);
    sent = 0;
    await expect(http({ 'content-length': '11' }).bytes(`${GRAPH_ROOT}/x`, 10)).rejects.toMatchObject({ code: 'SOURCE_FILE_TOO_LARGE' });
    expect(sent).toBeLessThan(2);
    const exact = new GraphHttp(() => Promise.resolve(new Response(new Uint8Array(10))), tokens, noSleep);
    expect((await exact.bytes(`${GRAPH_ROOT}/x`, 10)).byteLength).toBe(10);
  });

  it('reports a watched folder that does not exist', async () => {
    const { adapter } = setup({ SD: 'Nope/Missing', MS: 'Submittals/Materials' });
    await expect(adapter.pollChanges(null)).rejects.toBeInstanceOf(WatchedFolderNotFoundError);
  });

  it('refuses a delta link that points outside Microsoft Graph (the bearer token must not leak)', async () => {
    const { tenant, adapter } = setup();
    await expect(adapter.pollChanges('https://evil.example/delta?token=1')).rejects.toBeInstanceOf(GraphRequestError);
    expect(tenant.requests).toEqual([]);
  });

  it('retries throttling (429) and gives up on a persistent failure', async () => {
    const { tenant, adapter } = setup();
    tenant.failNext(429, 2);
    await expect(adapter.pollChanges(null)).resolves.toBeDefined();
    const again = setup();
    again.tenant.failNext(503, 10);
    await expect(again.adapter.pollChanges(null)).rejects.toMatchObject({ status: 503 });
  });
});

describe('token providers', () => {
  it('app mode asks Entra once and reuses the access token until it nearly expires', async () => {
    const tenant = new FakeGraphTenant();
    let now = 1_000_000;
    const provider = new AppTokenProvider(new EntraClient(tenant.fetch, tenant.tenantId, tenant.clientId, 's'), () => now);
    const first = await provider.accessToken();
    expect(await provider.accessToken()).toBe(first);
    expect(tenant.tokenRequests).toBe(1);
    now += 3_600_000;
    expect(await provider.accessToken()).not.toBe(first);
  });

  it('delegated mode needs a sign-in first, stores the rotated refresh token encrypted, and never in clear text', async () => {
    const tenant = new FakeGraphTenant();
    const state = new MemoryStateStore();
    const cipher = new TokenCipher('x'.repeat(40));
    const entra = new EntraClient(tenant.fetch, tenant.tenantId, tenant.clientId, null);
    const provider = new DelegatedTokenProvider(entra, state, cipher);
    await expect(provider.accessToken()).rejects.toMatchObject({ code: 'SHAREPOINT_SIGN_IN_REQUIRED' });
    await provider.store('refresh-0');
    const sealed = await state.get(REFRESH_TOKEN_KEY);
    expect(sealed).not.toContain('refresh-0');
    await provider.accessToken();
    const rotated = await state.get(REFRESH_TOKEN_KEY);
    expect(rotated).not.toBe(sealed);
    expect(cipher.decrypt(rotated ?? '')).toBe('refresh-1');
  });

  it('delegated mode fails clearly when the refresh token was revoked', async () => {
    const tenant = new FakeGraphTenant();
    const state = new MemoryStateStore();
    const provider = new DelegatedTokenProvider(
      new EntraClient(tenant.fetch, tenant.tenantId, tenant.clientId, null),
      state,
      new TokenCipher('y'.repeat(40)),
    );
    await provider.store('refresh-0');
    tenant.revokeRefreshTokens();
    await expect(provider.accessToken()).rejects.toBeInstanceOf(GraphRequestError);
  });
});

describe('TokenCipher', () => {
  it('round-trips, uses a fresh IV, and rejects a wrong key or a tampered value', () => {
    const cipher = new TokenCipher('a'.repeat(40));
    const a = cipher.encrypt('secret-token');
    expect(a).not.toBe(cipher.encrypt('secret-token'));
    expect(cipher.decrypt(a)).toBe('secret-token');
    expect(() => new TokenCipher('b'.repeat(40)).decrypt(a)).toThrow(/sign in again/);
    const [v, iv, tag, body] = a.split('.');
    const flipped = `${body?.startsWith('A') ? 'B' : 'A'}${body?.slice(1)}`;
    expect(() => cipher.decrypt([v, iv, tag, flipped].join('.'))).toThrow(/sign in again/);
    expect(() => cipher.decrypt('garbage')).toThrow(/sign in again/);
  });
});
