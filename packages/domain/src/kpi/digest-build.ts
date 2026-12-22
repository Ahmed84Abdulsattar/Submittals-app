import { matchesFilter } from '../evaluate/filter';
import type { EvaluatedRow, KpiFilter } from '../evaluate/types';
import { refKeyOf } from '../rules/revision';
import { classifiedBuckets, locationBuckets, namesOf, subcontractorBuckets, subcontractorLabel } from './buckets';
import { emptyStates, type KpiDigest, type ProjectDigest, type SubcontractorFigures } from './digest';
import { addToMonths, monthCountsOf, type MonthTally } from './progress';
import { reviewDigestOf } from './review-times';
import { selectRows, type KpiOptions, type ProjectRows } from './select';
import { addRow, emptyTally, isCounted, tallyOf } from './tally';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Figures = Mutable<Omit<SubcontractorFigures, 'spellings' | 'months'>> & { months: MonthTally };

/** One submittal of one subcontractor on a project. */
const submittalOf = (e: EvaluatedRow): string => `${e.row.logType}|${e.subcontractor.key}|${refKeyOf(e.row.submittalRef)}`;
const isSubmitted = (e: EvaluatedRow): boolean => e.row.dateSubmitted !== null || e.row.consultantCode !== null;

function figuresFor(byKey: Map<string, Figures>, e: EvaluatedRow): Figures {
  const { key, keys, mergedName } = e.subcontractor;
  const found = byKey.get(key);
  if (found !== undefined) return found;
  const created: Figures = {
    key, keys: [...keys], mergedName, label: subcontractorLabel(e), tally: emptyTally(),
    reviewedRev0: 0, approvedRev0: 0, submitted: 0, rounds: 0, months: {},
  };
  byKey.set(key, created);
  return created;
}

/** The Rev 0 answer and the rounds of the selected submittals, from every revision; terminated ones (X) never count. */
function addRevisions(byKey: Map<string, Figures>, selected: ReadonlySet<string>, revisions: readonly EvaluatedRow[]): void {
  const highest = new Map<string, { readonly key: string; readonly rev: number }>();
  for (const e of revisions) {
    const figures = figuresFor(byKey, e);
    addToMonths(figures.months, e);
    const id = submittalOf(e);
    if (e.revisionState === 'X' || !selected.has(id)) continue;
    if (e.row.rev === 0 && (e.kpiCategory === 'APPROVED' || e.kpiCategory === 'REJECTED')) {
      figures.reviewedRev0 += 1;
      if (e.kpiCategory === 'APPROVED') figures.approvedRev0 += 1;
    }
    if (isSubmitted(e) && e.row.rev >= (highest.get(id)?.rev ?? 0)) highest.set(id, { key: e.subcontractor.key, rev: e.row.rev });
  }
  for (const { key, rev } of highest.values()) {
    const figures = byKey.get(key);
    if (figures === undefined) continue;
    figures.submitted += 1;
    figures.rounds += rev + 1;
  }
}

/** `latest`: the counted rows with their dates in range; `revisions`: every row, whatever its dates. */
function subcontractorFigures(latest: readonly EvaluatedRow[], revisions: readonly EvaluatedRow[]): SubcontractorFigures[] {
  const byKey = new Map<string, Figures>();
  for (const e of latest) addRow(figuresFor(byKey, e).tally, e);
  addRevisions(byKey, new Set(latest.map(submittalOf)), revisions);
  const names = namesOf(latest);
  return [...byKey.values()].map((figures) => ({ ...figures, spellings: [...(names.get(figures.key)?.spellings ?? [])] }));
}

function countStates(population: readonly EvaluatedRow[]): KpiDigest['states'] {
  const states = emptyStates();
  for (const e of population) states[e.revisionState] += 1;
  return states;
}

/** The part of a digest the KPI summary reads. */
export type SummaryDigest = Pick<KpiDigest, 'states' | 'tally' | 'discipline' | 'group' | 'category' | 'location2' | 'subcontractor'>;

/** The summary part of an evaluated, filtered population (latest rows are picked here). */
export function summaryDigestOf(population: readonly EvaluatedRow[]): SummaryDigest {
  const counted = population.filter(isCounted);
  return {
    states: countStates(population),
    tally: tallyOf(counted),
    discipline: classifiedBuckets(counted, (e) => e.classification.discipline),
    group: classifiedBuckets(counted, (e) => e.classification.group),
    category: classifiedBuckets(counted, (e) => e.classification.category),
    location2: locationBuckets(counted, (e) => e.row.location2),
    subcontractor: subcontractorBuckets(counted),
  };
}

/**
 * The digest of one project's rows that are already evaluated, for a selection (ADR-0030). It selects as the row
 * functions do: the date range applies to the tally, the breakdowns, the review times and the latest rows of the
 * subcontractor figures; it is ignored for the monthly counts and for the earlier revisions the subcontractor figures read.
 *
 * `evaluated` must be `evaluateRows` over exactly the project's rows of the digest (the same rows, settings and report
 * date `digestOf` would use): revision states depend on which rows were evaluated together. Retired rows are left out here.
 */
export function digestOfEvaluated(evaluated: readonly EvaluatedRow[], filter: KpiFilter | undefined): KpiDigest {
  const live = evaluated.filter((e) => !e.row.retired);
  const select = (f: KpiFilter, withDates = true): EvaluatedRow[] => live.filter((e) => matchesFilter(e, f, withDates));
  const chosen: KpiFilter = filter ?? {};
  const everyone: KpiFilter = { ...chosen, subcontractors: undefined };
  const population = select(chosen);
  return {
    ...summaryDigestOf(population),
    months: monthCountsOf(select(chosen, false)),
    reviews: reviewDigestOf(population),
    subcontractorFigures: subcontractorFigures(select(everyone).filter(isCounted), select(everyone, false)),
  };
}

/** The digest of one project for a selection (ADR-0030): its rows evaluated (remembered per rows, D52), then digested. */
export function digestOf(project: ProjectRows, options: KpiOptions): KpiDigest {
  return digestOfEvaluated(selectRows([project], { today: options.today }), options.filter);
}

/** The digests of projects that hold their rows, in their order: how the row functions reach the digest rules. */
export function digestsOfProjects(
  projects: readonly (ProjectRows & { readonly projectId?: string })[],
  options: KpiOptions,
): ProjectDigest[] {
  return projects.map((p) => ({ projectId: p.projectId ?? '', settings: p.settings, digest: digestOf(p, options) }));
}
