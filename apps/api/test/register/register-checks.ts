import { listParam, portfolioQueryFromParams, submittalQueryFromParams, type FilterOptions, type PortfolioSubmittalQuery } from '@innovo/contracts';
import { addDays, type LogType } from '@innovo/domain';
import { expect } from 'vitest';
import { ExportRegister } from '../../src/modules/submittals/application/export-register';
import { GetFilterOptions, ListPortfolioSubmittals } from '../../src/modules/submittals/application/portfolio-queries';
import { ListSubmittals } from '../../src/modules/submittals/application/register-queries';
import { actorContext, type ActorRole } from '../../src/platform/actor-context';
import { referenceRegister } from '../support/reference-register';
import { pick, START_DAY, type Random, type RegisterWorld } from './register-world';

/** Who reads, and which projects they may see (the same list goes to both paths). */
export interface Reader {
  readonly userId: string;
  readonly role: ActorRole;
  readonly visible: readonly string[];
}

export type RawQuery = Record<string, string | readonly string[]>;

const SORT_FIELDS = [
  'submittalRef', 'rev', 'logType', 'discipline', 'category', 'group', 'subcontractor', 'status',
  'plannedSubmissionDate', 'dateSubmitted', 'dateReturned', 'dueDate', 'daysUnderReview', 'overdueDays', 'submissionDelayDays',
] as const;

const paramsOf = (raw: RawQuery): URLSearchParams => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) params.set(key, typeof value === 'string' ? value : listParam(value));
  return params;
};

/** A query string as the browser sends it, parsed by the contract (defaults applied). Null when the contract refuses it. */
export function parsedQuery(raw: RawQuery): PortfolioSubmittalQuery | null {
  const parsed = portfolioQueryFromParams(paramsOf(raw));
  return parsed.success ? parsed.data : null;
}

/** The same for one project's register (no `projectIds`). */
function parsedProjectQuery(raw: RawQuery) {
  const { projectIds, ...rest } = raw;
  void projectIds;
  const parsed = submittalQueryFromParams(paramsOf(rest));
  return parsed.success ? parsed.data : null;
}

const as = <T>(reader: Reader, work: () => Promise<T>): Promise<T> =>
  actorContext.runAs({ kind: 'user', userId: reader.userId, role: reader.role }, work);

/** ADR-0029 B6: one project's page, options and export through the same path; false when the contract refuses the query. */
function projectCheck(world: RegisterWorld) {
  const app = world.h.app;
  const reference = referenceRegister(app);
  const list = app.get(ListSubmittals, { strict: false });
  const options = app.get(GetFilterOptions, { strict: false });
  const exporter = app.get(ExportRegister, { strict: false });
  return async (reader: Reader, projectId: string, raw: RawQuery): Promise<boolean> => {
    const query = parsedProjectQuery(raw);
    if (query === null) return false;
    const page = await as(reader, () => list.execute(projectId, query));
    expect(page, `project page ${JSON.stringify(raw)}`).toEqual(await as(reader, () => reference.page([projectId], query)));
    const own = await as(reader, () => options.execute(projectId, query.logType));
    expect(own, `project options ${query.logType}`).toEqual(await as(reader, () => reference.options([projectId], query.logType)));
    const sheets = await as(reader, () => exporter.sheets(projectId, query));
    expect(sheets, `project export ${JSON.stringify(raw)}`).toEqual(await as(reader, () => reference.projectSheets(projectId, query)));
    return true;
  };
}

/** The register index path and the reference, as `reader`, must answer `toEqual` for the page, options and export. */
export function checker(world: RegisterWorld) {
  const app = world.h.app;
  const reference = referenceRegister(app);
  const list = app.get(ListPortfolioSubmittals, { strict: false });
  const options = app.get(GetFilterOptions, { strict: false });
  return {
    /** False (nothing compared) when the contract refuses the query, e.g. a generated `from` after `to`. */
    async page(reader: Reader, raw: RawQuery): Promise<boolean> {
      const query = parsedQuery(raw);
      if (query === null) return false;
      const actual = await as(reader, () => list.execute(reader.visible, query));
      const expected = await as(reader, () => reference.page(reader.visible, query));
      expect(actual, JSON.stringify(raw)).toEqual(expected);
      return true;
    },
    async options(reader: Reader, logType: LogType): Promise<FilterOptions> {
      const actual = await as(reader, () => options.acrossProjects(reader.visible, logType));
      const expected = await as(reader, () => reference.options(reader.visible, logType));
      expect(actual, `options ${logType}`).toEqual(expected);
      return actual;
    },
    project: projectCheck(world),
  };
}

const some = <T>(rand: Random, values: readonly T[], max = 3): T[] =>
  Array.from({ length: 1 + Math.floor(rand() * max) }, () => pick(rand, values));

/** A value as a user may type it: other case, extra spaces. */
const respelled = (rand: Random, value: string): string =>
  pick(rand, [value, value.toUpperCase(), value.toLowerCase(), ` ${value}  `, value.replace(' ', '  ')]);

function dimensions(rand: Random, raw: Record<string, string | string[]>, opts: FilterOptions, logType: LogType): void {
  const lists: [string, readonly string[]][] = [
    ['discipline', opts.disciplines], ['group', [...opts.groups, 'Nothing like it']], ['category', [...opts.categories, '?']],
    ['subcontractor', [...opts.subcontractors, '(none)', 'M/s ALPHA L.L.C.', 'gulf stl']],
  ];
  if (logType !== 'MS')
    lists.push(['location1', [...opts.location1, '(not set)']], ['location2', [...opts.location2, '(not set)']], ['location3', [...opts.location3, '(not set)']]);
  for (const [key, values] of lists) {
    if (values.length > 0 && rand() < 0.18) raw[key] = some(rand, values).map((v) => (key === 'discipline' ? v : respelled(rand, v)));
  }
}

function flags(rand: Random, raw: Record<string, string | string[]>): void {
  if (rand() < 0.2) raw['status'] = some(rand, ['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS']);
  if (rand() < 0.2) raw['revisionState'] = some(rand, ['L', 'S', 'X']);
  if (rand() < 0.15) raw['from'] = addDays(START_DAY, Math.floor(rand() * 120) - 90);
  if (rand() < 0.15) raw['to'] = addDays(typeof raw['from'] === 'string' ? raw['from'] : START_DAY, Math.floor(rand() * 60));
  if (rand() < 0.1) raw['overdue'] = 'true';
  if (rand() < 0.1) raw['overdueMin'] = String(1 + Math.floor(rand() * 20));
  if (rand() < 0.1) raw['overdueMax'] = String(Number(raw['overdueMin'] ?? 1) + Math.floor(rand() * 20));
  if (rand() < 0.1) raw['lateVsPlan'] = 'true';
  if (rand() < 0.1) raw['rejectedTwice'] = 'true';
  if (rand() < 0.12) raw['lookAhead'] = pick(rand, ['SUBMIT_14', 'SUBMIT_28', 'RETURN_14', 'RETURN_28']);
  if (rand() < 0.2) raw['includeRetired'] = pick(rand, ['true', 'false']);
  if (rand() < 0.2) raw['includeRemoved'] = pick(rand, ['true', 'false']);
}

/** A random but valid register query over the values the log has (and a few it has not). */
export function randomQuery(rand: Random, opts: Readonly<Record<LogType, FilterOptions>>, projectIds: readonly string[]): RawQuery {
  const logType = pick(rand, ['SD', 'MS', 'AB'] as const);
  const raw: Record<string, string | string[]> = { logType };
  dimensions(rand, raw, opts[logType], logType);
  flags(rand, raw);
  if (rand() < 0.15) raw['q'] = pick(rand, ['slab', 'FAÇADE', ' a-b ', '#3', 'sd-00', 'Ü', '10x', 'twin', 'dwg-1', 'x']);
  if (rand() < 0.15) raw['projectIds'] = some(rand, projectIds, 2);
  if (rand() < 0.75) raw['sort'] = `${rand() < 0.5 ? '-' : ''}${pick(rand, SORT_FIELDS)}`;
  raw['pageSize'] = pick(rand, ['1', '7', '50', '200']);
  raw['page'] = String(1 + Math.floor(rand() * (raw['pageSize'] === '1' ? 40 : 3)));
  return raw;
}
