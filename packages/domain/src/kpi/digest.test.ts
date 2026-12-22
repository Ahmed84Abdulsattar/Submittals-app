import { describe, expect, it } from 'vitest';
import { msSampleRows, row, unifiedSettings } from '../__tests__/builders';
import { FILTERS, REPORT_DATE, generatedPortfolio } from '../__tests__/portfolio.generator';
import { LOG_TYPES } from '../codes';
import { evaluateRows } from '../evaluate/evaluate-rows';
import type { KpiFilter } from '../evaluate/types';
import { computeKpis, computePortfolioKpis } from './compute-kpis';
import { KPI_DIGEST_REVISION, isUnfiltered, type ProjectDigest } from './digest';
import { digestOf, digestOfEvaluated } from './digest-build';
import {
  subcontractorDirectoryOfDigests,
  subcontractorKeyIn,
  subcontractorLogPartOfDigests,
  subcontractorProfileOfDigests,
} from './digest-subcontractors';
import { kpiSummaryOfDigests, monthlyProgressOfDigests, subcontractorKpisOfDigests } from './digest-summary';
import { computeMonthlyProgress } from './progress';
import { computeReviewTimes, reviewTimesOfDigests } from './review-times';
import type { KpiOptions } from './select';
import { subcontractorLogPart } from './subcontractor-logs';
import { computeSubcontractorPerformance, subcontractorPerformanceOfDigests } from './subcontractor-performance';
import type { IdentifiedProjectRows } from './subcontractor-types';
import { computeSubcontractorKpis, computeSubcontractorProfile, subcontractorDirectory } from './subcontractors';
import { tilesOf } from './tally';

/**
 * ADR-0030, proof 1: every result from digests equals the row function's result. Part of the normal unit suite: the row
 * functions count through the same helpers or read the digests themselves, and a rule that drifts apart fails here.
 */
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

/** As the table stores them: through JSON. */
const stored = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const digestsOf = (projects: readonly IdentifiedProjectRows[], options: KpiOptions): ProjectDigest[] =>
  projects.map((p) => ({ projectId: p.projectId, settings: p.settings, digest: stored(digestOf(p, options)) }));

/** A spelling or key of each firm, a merged name (Delta, Zeta), nobody, and a firm no row names. */
const NAMES = ['Al-Futtaim L.L.C.', 'beta', 'GAMMA TRADING LLC', 'Delta', 'Zeta', 'Epsilon Est.', '(none)', 'alfuttaim', 'Nobody Ltd'];
/** Thousands of comparisons: slow machines need more than the default five seconds. */
const SLOW = 60_000;

interface Case {
  readonly projects: IdentifiedProjectRows[];
  readonly options: KpiOptions;
  readonly digests: ProjectDigest[];
}

/** Every portfolio with every filter, digested once for all the tests below. */
let cases: Case[] | null = null;

function eachCase(check: (projects: IdentifiedProjectRows[], options: KpiOptions, digests: ProjectDigest[]) => void): void {
  cases ??= SEEDS.flatMap((seed) => {
    const projects = generatedPortfolio(seed);
    return FILTERS.map((filter) => {
      const options = { today: REPORT_DATE, filter };
      return { projects, options, digests: digestsOf(projects, options) };
    });
  });
  for (const c of cases) check(c.projects, c.options, c.digests);
}

describe('results from KPI digests equal the results from rows (ADR-0030)', () => {
  it('KPI summary: tiles, bases, bars, status tables, revision states', () => {
    eachCase((projects, options, digests) => {
      expect(kpiSummaryOfDigests(digests, options.today)).toEqual(computePortfolioKpis(projects, options));
    });
  }, SLOW);

  it('tiles of each project', () => {
    eachCase((projects, options, digests) => {
      projects.forEach((p, i) => {
        const tally = digests[i]?.digest.tally;
        expect(tally && tilesOf(tally)).toEqual(computeKpis(p.rows, p.settings, options).tiles);
      });
    });
  });

  it('subcontractors table, monthly progress and review times', () => {
    eachCase((projects, options, digests) => {
      expect(subcontractorKpisOfDigests(digests)).toEqual(computeSubcontractorKpis(projects, options));
      expect(monthlyProgressOfDigests(digests, options.today)).toEqual(computeMonthlyProgress(projects, options));
      expect(reviewTimesOfDigests(digests)).toEqual(computeReviewTimes(projects, options));
    });
  });

  it('subcontractor directory', () => {
    eachCase((projects, options, digests) => {
      expect(subcontractorDirectoryOfDigests(digests)).toEqual(subcontractorDirectory(projects, options));
    });
  });

  it('subcontractor profile and performance, by name and by key', () => {
    eachCase((projects, options, digests) => {
      for (const name of NAMES) {
        expect(subcontractorProfileOfDigests(digests, name, options.today)).toEqual(computeSubcontractorProfile(projects, name, options));
        const key = subcontractorKeyIn(projects, name);
        expect(subcontractorPerformanceOfDigests(digests, key)).toEqual(computeSubcontractorPerformance(projects, key, options));
      }
    });
  }, SLOW);

  it('a subcontractor in each log', () => {
    for (const seed of SEEDS.slice(0, 8)) {
      const projects = generatedPortfolio(seed);
      for (const filter of FILTERS.filter((f) => f.logTypes?.[0] === 'SD')) {
        const options = { today: REPORT_DATE, filter };
        for (const logType of LOG_TYPES) {
          const digests = digestsOf(projects, { ...options, filter: { ...filter, logTypes: [logType] } });
          for (const name of NAMES)
            expect(subcontractorLogPartOfDigests(digests, name, logType)).toEqual(subcontractorLogPart(projects, name, logType, options));
        }
      }
    }
  }, SLOW);

  it('the Material template sample (docs/data/fixtures)', () => {
    const project = { projectId: 'ms', rows: msSampleRows(), settings: unifiedSettings() };
    const options = { today: '2026-10-19', filter: { logTypes: ['MS' as const] } };
    const digests = digestsOf([project], options);
    expect(kpiSummaryOfDigests(digests, options.today)).toEqual(computePortfolioKpis([project], options));
    expect(subcontractorDirectoryOfDigests(digests)).toEqual(subcontractorDirectory([project], options));
    expect(reviewTimesOfDigests(digests)).toEqual(computeReviewTimes([project], options));
  });

  it('no project at all', () => {
    const options = { today: REPORT_DATE, filter: {} };
    expect(kpiSummaryOfDigests([], options.today)).toEqual(computePortfolioKpis([], options));
    expect(monthlyProgressOfDigests([], options.today)).toEqual(computeMonthlyProgress([], options));
    expect(reviewTimesOfDigests([])).toEqual(computeReviewTimes([], options));
    expect(subcontractorProfileOfDigests([], 'Beta Co', options.today)).toEqual(computeSubcontractorProfile([], 'Beta Co', options));
  });
});

describe('isUnfiltered', () => {
  it.each<[KpiFilter | undefined, boolean]>([
    [undefined, true],
    [{}, true],
    [{ logTypes: ['MS'] }, true],
    [{ logTypes: ['SD'], disciplines: [], dateRange: { from: null, to: null } }, true],
    [{ disciplines: ['ARC'] }, false],
    [{ groups: ['1. Structure'] }, false],
    [{ categories: ['x'] }, false],
    [{ subcontractors: ['Beta'] }, false],
    [{ location1: ['P01'] }, false],
    [{ location2: ['Tower A'] }, false],
    [{ location3: ['Roof / RF'] }, false],
    [{ dateRange: { from: '2026-01-01', to: null } }, false],
    [{ dateRange: { from: null, to: '2026-01-01' } }, false],
  ])('%j -> %s', (filter, expected) => {
    expect(isUnfiltered(filter)).toBe(expected);
  });
});

describe('the stored shape', () => {
  const rows = [
    row({ submittalRef: 'G-1', rev: 0, category: '1.04 Concrete Works', subcontractor: 'Beta Co', location2: 'Tower A', dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', consultantCode: 'C' }),
    row({ submittalRef: 'G-1', rev: 1, category: '1.04 Concrete Works', subcontractor: 'beta', location2: 'Tower A', dateSubmitted: '2026-10-01', dateReturned: '2026-10-20', consultantCode: 'B', clearCopy: 'N' }),
    row({ submittalRef: 'G-2', rev: 0, category: 'Not in the Lists', subcontractor: null, dateSubmitted: '2026-11-20', overdueDays: 11 }),
    row({ submittalRef: 'G-3', rev: 0, category: '1.05 Reinforcement', subcontractor: 'Beta Co', plannedSubmissionDate: '2026-12-01' }),
  ];
  const digest = digestOf({ rows, settings: unifiedSettings() }, { today: REPORT_DATE, filter: { logTypes: ['SD'] } });

  it('holds integers and strings only, so JSON keeps it whole', () => {
    expect(stored(digest)).toEqual(digest);
    const numbers: number[] = [];
    JSON.stringify(digest, (_key, value: unknown) => {
      if (typeof value === 'number') numbers.push(value);
      return value;
    });
    expect(numbers.every(Number.isInteger)).toBe(true);
  });

  it(`is the one of revision ${String(KPI_DIGEST_REVISION)}: when this fails, bump KPI_DIGEST_REVISION, then update the expectation`, () => {
    expect({ revision: KPI_DIGEST_REVISION, digest }).toMatchSnapshot();
  });
});

describe('digestOfEvaluated (ADR-0030: the indexer digests the rows it has already evaluated)', () => {
  it('gives the digest of digestOf from the evaluation of the same rows, for every portfolio and filter', () => {
    eachCase((projects, options) => {
      for (const project of projects) {
        const evaluated = evaluateRows(project.rows, project.settings, options.today);
        expect(digestOfEvaluated(evaluated, options.filter)).toEqual(digestOf(project, options));
      }
    });
  }, SLOW);

  it('leaves out retired rows and takes no filter as the whole log', () => {
    const rows = [...msSampleRows(), row({ submittalRef: 'MS-OLD-001', retired: true })];
    const project = { rows, settings: unifiedSettings() };
    const evaluated = evaluateRows(rows, project.settings, REPORT_DATE);
    const digest = digestOfEvaluated(evaluated, undefined);
    expect(digest).toEqual(digestOf(project, { today: REPORT_DATE }));
    expect(digest.states.L + digest.states.S + digest.states.X).toBe(rows.length - 1);
  });
});
