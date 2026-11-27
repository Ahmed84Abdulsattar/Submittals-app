import { addDays, classificationOf, listKey, overdueMissing, type RowWarningCode, type SubmittalRowData } from '@innovo/domain';
import { unknownDisciplineMessage, type Disciplines } from './disciplines';
import { inList } from './lists';
import type { ReferenceLists } from './lists-types';
import type { ParsedRow, ReviewDays, RowWarning } from './types';

export interface CheckEnv {
  readonly reportDate: string;
  readonly reviewDays: ReviewDays;
  readonly lists: ReferenceLists;
  /** Canonical disciplines with variants (ADR-0017); the file's own Discipline table is not used. */
  readonly disciplines: Disciplines;
  /** Category key -> its Lists Default Discipline that does not resolve (for the row warning text). */
  readonly unresolvedDefaults: ReadonlyMap<string, string>;
}

const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);

function dateWarnings(parsed: ParsedRow, env: CheckEnv): RowWarning[] {
  const out: RowWarning[] = [];
  const submitted = text(parsed.values.dateSubmitted);
  const returned = text(parsed.values.dateReturned);
  if (submitted && returned && returned < submitted) {
    out.push({ row: parsed.row, code: 'RETURNED_BEFORE_SUBMITTED', field: 'dateReturned', message: `Date Returned ${returned} is before Date Submitted ${submitted}` });
  }
  if (submitted && submitted > addDays(env.reportDate, 1)) {
    out.push({ row: parsed.row, code: 'FUTURE_DATE', field: 'dateSubmitted', message: `Date Submitted ${submitted} is after the report date ${env.reportDate}` });
  }
  return out;
}

/** UR row, not returned, past its review period, but the file's Overdue Days is empty: a stale file or a missing formula. */
function overdueWarning(parsed: ParsedRow, data: SubmittalRowData, env: CheckEnv): RowWarning[] {
  const unreadable = parsed.overdueEmpty || parsed.warnings.some((w) => w.field === 'overdueDays');
  const days = { reviewDaysRev0: env.reviewDays.rev0, reviewDaysResubmission: env.reviewDays.resubmission };
  if (!overdueMissing(data, unreadable, days, env.reportDate)) return [];
  return [{ row: parsed.row, code: 'OVERDUE_MISSING', field: 'overdueDays', message: 'Overdue Days is empty although the review period has passed; the file may be stale' }];
}

/** The Lists category of the row: SD / AB its Category, MS its Material Item's category. */
function categoryKeyOf(parsed: ParsedRow, env: CheckEnv): string {
  const { values: v } = parsed;
  if (parsed.logType !== 'MS') return listKey(text(v.category) ?? '');
  const item = listKey(text(v.materialItem) ?? '');
  return listKey(env.lists.materialItems.find((m) => listKey(m.name) === item)?.category ?? '');
}

function classificationWarning(parsed: ParsedRow, env: CheckEnv, code: RowWarningCode): RowWarning {
  const { values: v } = parsed;
  if (code === 'UNKNOWN_DISCIPLINE') {
    const value = env.unresolvedDefaults.get(categoryKeyOf(parsed, env)) ?? '';
    return { row: parsed.row, code, field: 'discipline', message: unknownDisciplineMessage(value) };
  }
  const sd = code === 'UNKNOWN_CATEGORY';
  const value = text(sd ? v.category : v.materialItem) ?? '';
  return { row: parsed.row, code, field: sd ? 'category' : 'materialItem', message: `${sd ? 'Category' : 'Material Item'} "${value}" is not in the Lists sheet` };
}

/** Category / material item / discipline warnings, from the domain's classification (one rule, ADR-0017 A4). */
function classificationWarnings(parsed: ParsedRow, env: CheckEnv): RowWarning[] {
  const { values: v } = parsed;
  const result = classificationOf(
    { logType: parsed.logType, category: text(v.category), materialItem: text(v.materialItem), sourceDiscipline: null },
    { ...env.lists, disciplines: env.disciplines },
  );
  return result.warnings.map((code) => classificationWarning(parsed, env, code));
}

function valueListWarnings(parsed: ParsedRow, env: CheckEnv): RowWarning[] {
  const out: RowWarning[] = [];
  const { locations } = env.lists;
  const lines = [['location1', locations.location1], ['location2', locations.location2], ['location3', locations.location3]] as const;
  for (const [field, list] of lines) {
    const value = text(parsed.values[field]);
    if (value !== null && list.length > 0 && !inList(list, value)) {
      out.push({ row: parsed.row, code: 'LOCATION_NOT_IN_LIST', field, message: `${value} is not in the project's ${field} list` });
    }
  }
  const sustainability = text(parsed.values.sustainabilityReview);
  if (sustainability !== null && env.lists.sustainability.length > 0 && !inList(env.lists.sustainability, sustainability)) {
    out.push({ row: parsed.row, code: 'VALUE_NOT_IN_LIST', field: 'sustainabilityReview', message: `Sustainability Review "${sustainability}" is not in the Lists sheet` });
  }
  return out;
}

/** Row warnings that need more than one cell or the Lists: dates, stale Overdue Days, classification, location lists. */
export function rowChecks(parsed: ParsedRow, data: SubmittalRowData, env: CheckEnv): RowWarning[] {
  return [
    ...dateWarnings(parsed, env),
    ...overdueWarning(parsed, data, env),
    ...classificationWarnings(parsed, env),
    ...valueListWarnings(parsed, env),
  ];
}
