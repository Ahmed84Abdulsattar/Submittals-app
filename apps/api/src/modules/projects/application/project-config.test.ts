import type { ReferenceLists } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { ProjectConfigService } from './project-config';
import type { ProjectHeader, ProjectRepository, ReferenceReader } from './ports';

/** P1: the portfolio's project configs are built from ONE batched read of the reference lists, not one per project. */

const header = (id: string, status: ProjectHeader['status'] = 'ACTIVE'): ProjectHeader => ({
  id, code: id.toUpperCase(), name: `Project ${id}`, client: null, consultant: null, mainContractor: null,
  reviewDaysRev0: 14, reviewDaysResubmission: 7, status, rejectionTarget: 0.1, excelAgeWarningDays: 7, lastSyncedAt: null,
});

const listsFor = (id: string): ReferenceLists => ({
  disciplines: [], categories: [{ name: `cat-${id}`, group: 'G', groupCode: 'G', defaultDiscipline: '' }], materialItems: [],
  statusCodes: [], locations: { location1: [id], location2: [], location3: [] },
});

function service(headers: readonly ProjectHeader[]) {
  const calls: string[] = [];
  const projects = {
    findById: (id: string) => Promise.resolve(headers.find((h) => h.id === id) ?? null),
    list: (filter: { ids?: readonly string[]; status?: string }) =>
      Promise.resolve(headers.filter((h) => (filter.ids === undefined || filter.ids.includes(h.id)) && (filter.status === undefined || h.status === filter.status))),
  } as unknown as ProjectRepository;
  const reference: ReferenceReader = {
    statusCodesOf: () => Promise.resolve([]),
    subcontractorAliases: () => Promise.resolve([{ fromKey: 'gulfstl', toKey: 'gulfsteel', toName: 'Gulf Steel' }]),
    listsOf: (id) => {
      calls.push(`one:${id}`);
      return Promise.resolve(listsFor(id));
    },
    listsOfMany: (ids) => {
      calls.push(`many:${ids.join(',')}`);
      return Promise.resolve(new Map(ids.map((id) => [id, listsFor(id)] as const)));
    },
  };
  return { calls, config: new ProjectConfigService(projects, reference) };
}

describe('ProjectConfigService', () => {
  it('listActiveProjects: one batched read for all active projects, each with its own lists', async () => {
    const { calls, config } = service([header('a'), header('b'), header('p', 'PENDING')]);
    const active = await config.listActiveProjects();
    expect(calls).toEqual(['many:a,b']);
    expect(active.map((p) => [p.id, p.settings.locations.location1])).toEqual([['a', ['a']], ['b', ['b']]]);
    expect(active[0]?.settings).toMatchObject({ reviewDaysRev0: 14, reviewDaysResubmission: 7, rejectionTarget: 0.1 });
    // ADR-0015 A2: the merged subcontractor names are part of every project's rule settings.
    for (const p of active) expect(p.settings.subcontractorAliases?.map((a) => [a.fromKey, a.toKey])).toEqual([['gulfstl', 'gulfsteel']]);
  });

  it('getProjectConfigs: the existing projects of the ids (any status) in one read; none asked, nothing read', async () => {
    const { calls, config } = service([header('a'), header('p', 'PENDING')]);
    expect((await config.getProjectConfigs(['p', 'zz', 'a'])).map((p) => p.id).sort()).toEqual(['a', 'p']);
    expect(await config.getProjectConfigs([])).toEqual([]);
    expect(calls).toEqual(['many:a,p']);
  });

  it('getProjectConfig keeps reading one project', async () => {
    const { calls, config } = service([header('a')]);
    expect((await config.getProjectConfig('a'))?.settings).toMatchObject({ categories: [{ name: 'cat-a' }], subcontractorAliases: [{ toName: 'Gulf Steel' }] });
    expect(await config.getProjectConfig('zz')).toBeNull();
    expect(calls).toEqual(['one:a']);
  });
});
