import {
  listParam,
  portfolioFiltersFromParams,
  subcontractorLogsQueryFromParams,
  subcontractorQueryFromParams,
} from '@innovo/contracts';
import { expect } from 'vitest';
import { SubcontractorNotFoundError } from '../../src/modules/reporting/domain/errors';
import { GetPortfolioKpis } from '../../src/modules/reporting/application/get-kpis';
import { GetSubcontractorDirectory, GetSubcontractorLogs, GetSubcontractorProfile } from '../../src/modules/reporting/application/subcontractors';
import { actorContext } from '../../src/platform/actor-context';
import { referenceKpis } from '../support/reference-kpis';
import type { RawQuery, Reader } from './register-checks';
import type { RegisterWorld } from './register-world';

/** How many subcontractors of a directory get their profile and logs compared (each reads every log three times). */
const PROFILES_PER_CHECK = 5;

const paramsOf = (raw: RawQuery): URLSearchParams => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) params.set(key, typeof value === 'string' ? value : listParam(value));
  return params;
};

const as = <T>(reader: Reader, work: () => Promise<T>): Promise<T> =>
  actorContext.runAs({ kind: 'user', userId: reader.userId, role: reader.role }, work);

/** What the logs page takes of a query: projects and dates. */
function logsPartOf(raw: RawQuery): RawQuery {
  const part: Record<string, string | readonly string[]> = {};
  for (const key of ['projectIds', 'from', 'to']) {
    const value = raw[key];
    if (value !== undefined) part[key] = value;
  }
  return part;
}

/** Null where the use case answers SubcontractorNotFound (the reference's null). */
async function orNotFound<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof SubcontractorNotFoundError) return null;
    throw error;
  }
}

/** The KPI digest path (the use cases) and the reference (all rows at once), as `reader`, must answer `toEqual`. */
export function kpiChecker(world: RegisterWorld) {
  const app = world.h.app;
  const reference = referenceKpis(app);
  const portfolio = app.get(GetPortfolioKpis, { strict: false });
  const directory = app.get(GetSubcontractorDirectory, { strict: false });
  const profile = app.get(GetSubcontractorProfile, { strict: false });
  const logs = app.get(GetSubcontractorLogs, { strict: false });
  const logsCheck = async (reader: Reader, key: string, raw: RawQuery): Promise<void> => {
    const parsed = subcontractorLogsQueryFromParams(paramsOf(logsPartOf(raw)));
    if (!parsed.success) return;
    const query = parsed.data;
    const actual = await as(reader, () => orNotFound(logs.execute(key, { visibleProjectIds: reader.visible, query })));
    expect(actual, `logs ${key} ${JSON.stringify(raw)}`).toEqual(await as(reader, () => reference.logs(reader.visible, key, query)));
  };
  return {
    /** False (nothing compared) when the contract refuses the query, e.g. a location filter on Materials. */
    async portfolio(reader: Reader, raw: RawQuery): Promise<boolean> {
      const parsed = portfolioFiltersFromParams(paramsOf(raw));
      if (!parsed.success) return false;
      const filters = parsed.data;
      const actual = await as(reader, () => portfolio.execute({ visibleProjectIds: reader.visible, filters }));
      expect(actual, `kpis ${JSON.stringify(raw)}`).toEqual(await as(reader, () => reference.portfolioKpis(reader.visible, filters)));
      return true;
    },
    /** The directory, then the profile and the three logs of its first subcontractors and of an unknown one. */
    async subcontractors(reader: Reader, raw: RawQuery): Promise<boolean> {
      const parsed = subcontractorQueryFromParams(paramsOf(raw));
      if (!parsed.success) return false;
      const query = parsed.data;
      const request = { visibleProjectIds: reader.visible, query };
      const items = (await as(reader, () => directory.execute(request))).items;
      expect({ items }, `directory ${JSON.stringify(raw)}`).toEqual(await as(reader, () => reference.directory(reader.visible, query)));
      for (const key of [...items.slice(0, PROFILES_PER_CHECK).map((s) => s.key), 'nobody at all']) {
        const actual = await as(reader, () => orNotFound(profile.execute(key, request)));
        expect(actual, `profile ${key} ${JSON.stringify(raw)}`).toEqual(await as(reader, () => reference.profile(reader.visible, key, query)));
        await logsCheck(reader, key, raw);
      }
      return true;
    },
  };
}
