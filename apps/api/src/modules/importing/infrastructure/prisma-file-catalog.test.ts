import { describe, expect, it, vi } from 'vitest';
import type { TransactionRunner } from '../../../database';
import { PrismaFileCatalog } from './prisma-file-catalog';

const P1 = '11111111-1111-4111-8111-111111111111';
const F1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const F2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const LISTED = { syncRuns: { some: { dryRun: false } } };
const NEWEST_FIRST = [{ createdAt: 'desc' }, { id: 'asc' }];

/** N2: the catalog filters in the database; the history of file versions never leaves it. */
function setup(picked: { logs?: string[]; items?: string[]; imports?: { projectId: string; lastImportAt: Date }[] } = {}) {
  const findMany = vi.fn<(args: unknown) => Promise<never[]>>(() => Promise.resolve([]));
  const sqlOf = (sql: TemplateStringsArray): string => sql.join('?');
  const queryRaw = vi.fn<(sql: TemplateStringsArray, ...values: unknown[]) => Promise<unknown[]>>((sql) => {
    const text = sqlOf(sql);
    if (text.includes('DISTINCT ON (f.project_id, f.log_type)')) return Promise.resolve((picked.logs ?? []).map((id) => ({ id })));
    if (text.includes('DISTINCT ON (f.sharepoint_item_id)')) return Promise.resolve((picked.items ?? []).map((id) => ({ id })));
    return Promise.resolve(picked.imports ?? []);
  });
  const client = { sourceFile: { findMany }, user: { findMany: vi.fn(() => Promise.resolve([])) }, $queryRaw: queryRaw };
  const runner = { current: () => client } as unknown as TransactionRunner;
  return { findMany, queryRaw, sqlOf, catalog: new PrismaFileCatalog(runner) };
}

const whereOf = (findMany: ReturnType<typeof setup>['findMany']): unknown => (findMany.mock.calls[0]?.[0] as { where: unknown }).where;

describe('PrismaFileCatalog.list filters in SQL', () => {
  it('every listed file when nothing is asked, newest first, without a limit (the Files page)', async () => {
    const { findMany, queryRaw, catalog } = setup();
    await catalog.list({});
    expect(findMany.mock.calls[0]?.[0]).toMatchObject({ where: { AND: [LISTED] }, orderBy: NEWEST_FIRST });
    expect(findMany.mock.calls[0]?.[0]).not.toHaveProperty('take');
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('the files of a status or picked by PostgreSQL as the newest of their log or SharePoint item', async () => {
    const { findMany, queryRaw, sqlOf, catalog } = setup({ logs: [F1], items: [F2] });
    await catalog.list({ only: { statuses: ['ACTIVE', 'PENDING'], newestOfLog: true, newestOfUnmatchedItem: true } });
    expect(whereOf(findMany)).toEqual({ AND: [LISTED, { OR: [{ status: { in: ['ACTIVE', 'PENDING'] } }, { id: { in: [F1, F2] } }] }] });
    const [logs, items] = queryRaw.mock.calls.map(([sql]) => sqlOf(sql));
    expect(logs).toMatch(/project_id IS NOT NULL[\s\S]*dry_run = false[\s\S]*ORDER BY f\.project_id, f\.log_type, f\.created_at DESC, f\.id ASC/);
    expect(items).toMatch(/u\.project_id IS NULL[\s\S]*dry_run = false[\s\S]*ORDER BY f\.sharepoint_item_id, f\.created_at DESC, f\.id ASC/);
  });

  it('only the statuses: no newest-of read; nothing to match is no file', async () => {
    const { findMany, queryRaw, catalog } = setup();
    await catalog.list({ projectIds: [P1, 'not-a-uuid'], only: { statuses: ['ACTIVE'] } });
    expect(whereOf(findMany)).toEqual({ AND: [LISTED, { projectId: { in: [P1] } }, { OR: [{ status: { in: ['ACTIVE'] } }] }] });
    expect(queryRaw).not.toHaveBeenCalled();
    await catalog.list({ only: { newestOfLog: true } });
    expect(findMany.mock.calls[1]?.[0]).toMatchObject({ where: { AND: [LISTED, { OR: [] }] } });
  });

  it('files with or without a project, of one SharePoint item or by id, and the newest few', async () => {
    const { findMany, catalog } = setup();
    await catalog.list({ hasProject: true, take: 5 });
    await catalog.list({ hasProject: false, sharepointItemId: 'item-1' });
    await catalog.list({ hasProject: false, ids: [F1, 'x'] });
    const asked = findMany.mock.calls.map(([args]) => args);
    expect(asked[0]).toEqual(expect.objectContaining({ where: { AND: [LISTED, { projectId: { not: null } }] }, orderBy: NEWEST_FIRST, take: 5 }));
    expect(asked[1]).toEqual(expect.objectContaining({ where: { AND: [LISTED, { projectId: null }, { sharepointItemId: 'item-1' }] } }));
    expect(asked[2]).toEqual(expect.objectContaining({ where: { AND: [LISTED, { projectId: null }, { id: { in: [F1] } }] } }));
  });

  it('a project or uploader that is not a uuid matches no file and asks nothing', async () => {
    const { findMany, catalog } = setup();
    expect(await catalog.list({ projectId: 'nope' })).toEqual([]);
    expect(await catalog.list({ uploadedBy: 'nope' })).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe('PrismaFileCatalog.lastImportsOf', () => {
  it('one statement: the newest real run of each file (as the list picks it), its latest finish per project', async () => {
    const at = new Date('2026-12-01T08:00:00.000Z');
    const { queryRaw, sqlOf, catalog } = setup({ imports: [{ projectId: P1, lastImportAt: at }] });
    expect(await catalog.lastImportsOf([P1, 'not-a-uuid'])).toEqual(new Map([[P1, at]]));
    expect(queryRaw).toHaveBeenCalledTimes(1);
    const [sql, ...values] = queryRaw.mock.calls[0] ?? [];
    expect(sqlOf(sql as TemplateStringsArray)).toMatch(
      /LATERAL[\s\S]*dry_run = false[\s\S]*ORDER BY s\.started_at DESC, s\.id ASC[\s\S]*LIMIT 1[\s\S]*<> 'DISCARDED'[\s\S]*finished_at IS NOT NULL[\s\S]*GROUP BY f\.project_id/,
    );
    expect(values).toEqual([[P1]]);
  });

  it('asks nothing for no projects', async () => {
    const { queryRaw, catalog } = setup();
    expect(await catalog.lastImportsOf(['not-a-uuid'])).toEqual(new Map());
    expect(queryRaw).not.toHaveBeenCalled();
  });
});
