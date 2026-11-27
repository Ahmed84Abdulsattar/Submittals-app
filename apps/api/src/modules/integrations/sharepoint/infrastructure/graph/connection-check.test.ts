import { describe, expect, it } from 'vitest';
import type { SharePointConfig } from '../../../../../platform/config';
import { CheckSharePointConnection } from '../../application/check-connection.use-case';
import { buildSharePointAdapters } from '../build-adapters';
import { commandLineSharePointCheck } from '../command-line-check';
import { MemoryStateStore } from '../memory-state.store';
import { FakeGraphTenant } from './fake-graph.fixture';
import type { FetchLike } from './graph-http';

const SECRET = 'client-secret-value';

type Enabled = Extract<SharePointConfig, { enabled: true }>;

const appConfig = (tenant: FakeGraphTenant, folders: Partial<Record<'SD' | 'MS' | 'AB', string>> = tenant.folderPaths): Enabled => ({
  enabled: true,
  auth: 'app',
  tenantId: tenant.tenantId,
  clientId: tenant.clientId,
  clientSecret: SECRET,
  tokenKey: null,
  siteUrl: tenant.siteUrl,
  folders: { SD: folders.SD ?? '', MS: folders.MS ?? '', ...(folders.AB === undefined ? {} : { AB: folders.AB }) },
  pollMinutes: 5,
});

const check = (config: SharePointConfig, fetcher: FetchLike) =>
  new CheckSharePointConnection(buildSharePointAdapters(config, new MemoryStateStore(), fetcher).probe).execute();

/** A fetch that answers `status` for URLs matching `match` and passes everything else to the fake tenant. */
const failing = (tenant: FakeGraphTenant, match: RegExp, status: number, body: object = {}): FetchLike =>
  (input, init) =>
    match.test(String(input))
      ? Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))
      : tenant.fetch(input, init);

describe('SharePoint go-live connection check (D58, fake tenant)', () => {
  it('passes token, site, library and the three folders with their file counts', async () => {
    const tenant = new FakeGraphTenant();
    tenant.put('SD', 'i128 SD log.xlsx', new Uint8Array([1]));
    tenant.put('SD', '~$i128 SD log.xlsx', new Uint8Array([1]));
    tenant.put('MS', 'i128 MS log.xlsx', new Uint8Array([1]));
    tenant.put('MS', 'notes.pdf', new Uint8Array([1]));
    const report = await check(appConfig(tenant), tenant.fetch);
    expect(report.ok).toBe(true);
    expect(report.auth).toBe('app');
    expect(report.steps.map((s) => [s.step, s.logType ?? null, s.status])).toEqual([
      ['token', null, 'ok'],
      ['site', null, 'ok'],
      ['library', null, 'ok'],
      ['folder', 'SD', 'ok'],
      ['folder', 'MS', 'ok'],
      ['folder', 'AB', 'ok'],
    ]);
    expect(report.steps.filter((s) => s.step === 'folder').map((s) => [s.files, s.workbooks])).toEqual([
      [2, 1],
      [2, 1],
      [0, 0],
    ]);
  });

  it('explains rejected app credentials and skips the rest; never echoes the secret', async () => {
    const tenant = new FakeGraphTenant();
    const fetcher = failing(tenant, /login\.microsoftonline\.com/, 401, { error: 'invalid_client' });
    const report = await check(appConfig(tenant), fetcher);
    expect(report.ok).toBe(false);
    expect(report.steps[0]).toMatchObject({ step: 'token', status: 'failed' });
    expect(report.steps[0]?.detail).toContain('SHAREPOINT_CLIENT_SECRET');
    expect(report.steps.slice(1).every((s) => s.status === 'skipped')).toBe(true);
    expect(JSON.stringify(report)).not.toContain(SECRET);
  });

  it('explains a site the app has no access to', async () => {
    const tenant = new FakeGraphTenant();
    const report = await check(appConfig(tenant), failing(tenant, /\/sites\/contoso/, 403));
    expect(report.steps[1]).toMatchObject({ step: 'site', status: 'failed' });
    expect(report.steps[1]?.detail).toContain('Sites.Selected');
  });

  it('reports a wrong or missing folder on its own step and still checks the others', async () => {
    const tenant = new FakeGraphTenant();
    const report = await check(appConfig(tenant, { SD: tenant.folderPaths.SD, MS: 'Wrong/Folder' }), tenant.fetch);
    expect(report.ok).toBe(false);
    const folders = report.steps.filter((s) => s.step === 'folder');
    expect(folders.map((s) => [s.logType, s.status])).toEqual([
      ['SD', 'ok'],
      ['MS', 'failed'],
      ['AB', 'failed'],
    ]);
    expect(folders[1]?.detail).toContain('not found');
    expect(folders[2]?.detail).toContain('SHAREPOINT_AB_FOLDER');
  });

  it('says so when SharePoint sync is switched off', async () => {
    const report = await new CheckSharePointConnection(null).execute();
    expect(report).toMatchObject({ ok: false, auth: null });
    expect(report.steps[0]?.detail).toContain('SHAREPOINT_ENABLED=false');
  });

  it('runs from the command line in app mode only', async () => {
    const tenant = new FakeGraphTenant();
    const cli = commandLineSharePointCheck(appConfig(tenant), tenant.fetch);
    if ('refused' in cli) throw new Error('expected a check');
    expect((await cli.execute()).ok).toBe(true);
    const delegated = commandLineSharePointCheck({ ...appConfig(tenant), auth: 'delegated', tokenKey: 'k'.repeat(40) });
    expect(delegated).toMatchObject({ refused: expect.stringContaining('/api/integrations/sharepoint/check') });
  });
});
