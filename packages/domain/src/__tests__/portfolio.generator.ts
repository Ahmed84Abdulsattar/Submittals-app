import type { ConsultantCode, LogType } from '../codes';
import { addDays } from '../dates';
import type { KpiFilter } from '../evaluate/types';
import type { IdentifiedProjectRows } from '../kpi/subcontractor-types';
import type { ProjectSettings, SubcontractorAlias } from '../project';
import { planSubcontractorMerge } from '../rules/subcontractor-alias';
import type { SubmittalRowData } from '../submittal';
import { row, unifiedSettings } from './builders';
import { CATEGORIES, LOCATIONS, MATERIAL_ITEMS } from './unified-lists.fixture';

/** Generated portfolios for the digest property test (ADR-0030): the same seed always gives the same projects. */
export type Random = () => number;

/** mulberry32: small, repeatable, good enough to vary test data. */
export function seeded(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(random: Random, items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
const chance = (random: Random, share: number): boolean => random() < share;

export const REPORT_DATE = '2026-12-15';

const LOG_TYPE_POOL: readonly LogType[] = ['SD', 'SD', 'SD', 'MS', 'MS', 'AB'];
const CODES: readonly (ConsultantCode | null)[] = ['A', 'A', 'B', 'B', 'C', 'D', 'E', 'TR', null, null, null];
/** Spellings of five firms and of nobody: case, legal forms, spaces, blank. */
export const SUBCONTRACTORS: readonly (string | null)[] = [
  'Al-Futtaim L.L.C.', 'AL FUTTAIM LLC', 'al futtaim llc', 'Beta Co', 'beta', ' Beta Co. ', 'Gamma Trading',
  'GAMMA TRADING LLC', 'Delta', 'Epsilon Est.', 'Zeta', null, null, '  ', '(none)',
];
const CATEGORY_NAMES = [...CATEGORIES.slice(0, 14).map((c) => c[0]), '1.04 concrete  works', 'Not in the Lists', null];
const ITEM_NAMES = [...MATERIAL_ITEMS.slice(0, 12).map((m) => m[0]), 'Unknown item', null];
const LOCATION2 = [...LOCATIONS.location2, 'tower a', 'Annex', ' ', null];

/** A day between mid 2025 and early 2027, so some rows fall outside the 12 months and some after the report date. */
const day = (random: Random): string => addDays('2025-06-01', Math.floor(random() * 600));
const maybeDay = (random: Random, share: number): string | null => (chance(random, share) ? day(random) : null);

function datesOf(random: Random) {
  const dateSubmitted = maybeDay(random, 0.75);
  const returned = dateSubmitted !== null && chance(random, 0.6);
  return {
    plannedSubmissionDate: maybeDay(random, 0.7),
    dateSubmitted,
    // Now and then before Date Submitted: an answer that is in no review time.
    dateReturned: returned ? addDays(dateSubmitted, Math.floor(random() * 40) - 3) : null,
  };
}

function rowOf(random: Random, refs: number): SubmittalRowData {
  const logType = pick(random, LOG_TYPE_POOL);
  const legacy = chance(random, 0.15);
  const ref = `R-${String(Math.floor(random() * refs))}`;
  return row({
    logType,
    submittalRef: chance(random, 0.1) ? ref.toLowerCase() : ref,
    rev: Math.floor(random() * 4),
    category: logType === 'MS' ? null : pick(random, CATEGORY_NAMES),
    materialItem: logType === 'MS' ? pick(random, ITEM_NAMES) : null,
    sourceDiscipline: legacy ? pick(random, ['STR', 'AR', 'XX', null]) : null,
    subcontractor: pick(random, SUBCONTRACTORS),
    ...datesOf(random),
    consultantCode: pick(random, CODES),
    overdueDays: chance(random, 0.3) ? Math.floor(random() * 45) : 0,
    overdueSource: legacy ? 'CALCULATED' : 'EXCEL',
    location2: logType === 'MS' ? null : pick(random, LOCATION2),
    clearCopy: pick(random, ['Y', 'N', null]),
    source: legacy ? 'LEGACY' : 'UNIFIED',
    retired: legacy && chance(random, 0.4),
  });
}

function settingsOf(random: Random, aliases: readonly SubcontractorAlias[]): ProjectSettings {
  const base = unifiedSettings(pick(random, [14, 14, 10]), pick(random, [14, 7]));
  const reversed = chance(random, 0.3);
  // The same discipline written in another case: one key, two labels across projects.
  const lowerCase = chance(random, 0.4);
  const disciplines = base.disciplines.map((d) => (lowerCase ? { ...d, code: d.code.toLowerCase() } : d));
  return {
    ...base,
    rejectionTarget: pick(random, [0.1, 0.1, 0.15]),
    disciplines: reversed ? [...disciplines].reverse() : disciplines,
    categories: chance(random, 0.3) ? [...base.categories.slice(20), ...base.categories.slice(0, 20)] : base.categories,
    locations: chance(random, 0.3) ? { ...base.locations, location2: ['Annex', ...base.locations.location2] } : base.locations,
    subcontractorAliases: aliases,
  };
}

/** One or two merges an admin made, or none. */
function aliasesOf(random: Random): SubcontractorAlias[] {
  if (chance(random, 0.4)) return [];
  const first = planSubcontractorMerge([], 'Delta', 'Beta Co');
  return chance(random, 0.5) ? [first] : [first, planSubcontractorMerge([first], 'Zeta', 'Gamma Trading')];
}

const BOTH_MERGES = [planSubcontractorMerge([], 'Delta', 'Beta Co'), planSubcontractorMerge([], 'Zeta', 'Gamma Trading')];

/**
 * In the app every project carries the same merged names. Every fourth seed breaks that on purpose (the first project
 * has none, the others both), so a result from digests is also proven where a name means two things.
 */
function aliasesFor(seed: number, random: Random): (project: number) => readonly SubcontractorAlias[] {
  const shared = aliasesOf(random);
  return seed % 4 === 0 ? (project) => (project === 0 ? [] : BOTH_MERGES) : () => shared;
}

export function generatedPortfolio(seed: number): IdentifiedProjectRows[] {
  const random = seeded(seed);
  const aliases = aliasesFor(seed, random);
  const count = seed % 4 === 0 ? 3 : 1 + Math.floor(random() * 5);
  return Array.from({ length: count }, (_, p) => {
    const size = seed % 4 === 0 ? 80 : pick(random, [0, 3, 40, 120]);
    const refs = Math.max(1, Math.floor(size / 2));
    return {
      projectId: `p${String(p + 1)}`,
      settings: settingsOf(random, aliases(p)),
      rows: Array.from({ length: size }, () => rowOf(random, refs)),
    };
  });
}

/** The filters the dashboards and the subcontractor pages send, alone and together; the first one selects a whole log. */
export const FILTERS: readonly KpiFilter[] = [
  { logTypes: ['SD'] },
  { logTypes: ['MS'] },
  {},
  { logTypes: ['SD'], disciplines: ['stu', 'ARC'] },
  { logTypes: ['SD'], groups: ['1. Structure'], categories: [] },
  { logTypes: ['SD'], categories: ['1.04 Concrete Works', 'Not in the Lists'] },
  { logTypes: ['SD'], subcontractors: ['Beta Co', 'al futtaim'] },
  { logTypes: ['SD'], subcontractors: ['delta'] },
  { logTypes: ['AB'], location2: ['Tower A', '(not set)'] },
  { logTypes: ['SD'], dateRange: { from: '2026-03-01', to: '2026-09-30' } },
  { logTypes: ['MS'], dateRange: { from: null, to: '2026-06-30' }, subcontractors: ['Gamma Trading'] },
  { logTypes: ['SD'], dateRange: { from: null, to: null } },
];
