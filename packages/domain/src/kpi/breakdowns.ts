import { LOCATION_NOT_SET, NO_SUBCONTRACTOR, UNKNOWN_CLASSIFICATION } from '../codes';
import { locationKey, subcontractorKey } from '../evaluate/filter';
import type { EvaluatedRow } from '../evaluate/types';
import { hasLocations, type ProjectSettings } from '../project';
import { listKey } from '../rules/classification';
import { addRow, emptyTally, toBar, type Tally } from './tally';
import type { BreakdownBar } from './types';

interface Bucket {
  label: string;
  tally: Tally;
}

/** Configured entries (settings order, zero rows kept when `keepEmpty`) first, then other keys found in the data. */
interface Dimension {
  readonly keyOf: (e: EvaluatedRow) => string;
  readonly labelOf: (e: EvaluatedRow) => string;
  readonly configured: readonly { key: string; label: string }[];
  readonly keepEmpty: boolean;
  /** Order of the keys not configured. */
  readonly sortOthers: (a: [string, Bucket], b: [string, Bucket]) => number;
}

const byLabel = (a: [string, Bucket], b: [string, Bucket]): number =>
  a[1].label.localeCompare(b[1].label);
const byTotalThenLabel = (a: [string, Bucket], b: [string, Bucket]): number =>
  b[1].tally.total - a[1].tally.total || byLabel(a, b);
/** Placeholders ("?", "(none)", "(not set)") go last. */
const PLACEHOLDERS = [UNKNOWN_CLASSIFICATION, NO_SUBCONTRACTOR, LOCATION_NOT_SET].map((p) =>
  p.toLowerCase(),
);

function breakdown(rows: readonly EvaluatedRow[], d: Dimension): BreakdownBar[] {
  const buckets = new Map<string, Bucket>(
    d.configured.map((c) => [c.key, { label: c.label, tally: emptyTally() }]),
  );
  for (const e of rows) {
    const key = d.keyOf(e);
    const bucket = buckets.get(key) ?? { label: d.labelOf(e), tally: emptyTally() };
    addRow(bucket.tally, e);
    buckets.set(key, bucket);
  }
  const configured = new Set(d.configured.map((c) => c.key));
  const others = [...buckets].filter(([key]) => !configured.has(key));
  const placeholderLast = (a: [string, Bucket], b: [string, Bucket]): number =>
    Number(PLACEHOLDERS.includes(a[0])) - Number(PLACEHOLDERS.includes(b[0])) || d.sortOthers(a, b);
  const ordered = [
    ...[...buckets].filter(([key]) => configured.has(key)),
    ...others.sort(placeholderLast),
  ];
  return ordered
    .filter(([, b]) => d.keepEmpty || b.tally.total > 0)
    .map(([key, b]) => toBar(key, b.label, b.tally));
}

function uniqueBy<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(keyOf(item)) && Boolean(seen.add(keyOf(item))));
}

export function byDiscipline(
  rows: readonly EvaluatedRow[],
  settings: ProjectSettings,
): BreakdownBar[] {
  return breakdown(rows, {
    keyOf: (e) => listKey(e.classification.discipline),
    labelOf: (e) => e.classification.discipline,
    configured: settings.disciplines.map((d) => ({ key: listKey(d.code), label: d.code })),
    keepEmpty: true,
    sortOthers: byLabel,
  });
}

export function byGroup(rows: readonly EvaluatedRow[], settings: ProjectSettings): BreakdownBar[] {
  const groups = uniqueBy(settings.categories, (c) => listKey(c.group));
  return breakdown(rows, {
    keyOf: (e) => listKey(e.classification.group),
    labelOf: (e) => e.classification.group,
    configured: groups.map((c) => ({ key: listKey(c.group), label: c.group })),
    keepEmpty: true,
    sortOthers: byLabel,
  });
}

export function byCategory(
  rows: readonly EvaluatedRow[],
  settings: ProjectSettings,
): BreakdownBar[] {
  return breakdown(rows, {
    keyOf: (e) => listKey(e.classification.category),
    labelOf: (e) => e.classification.category,
    configured: settings.categories.map((c) => ({ key: listKey(c.name), label: c.name })),
    keepEmpty: false,
    sortOthers: byLabel,
  });
}

/** Subcontractor bars (D2): trimmed, case-insensitive, blank = "(none)"; label = first spelling seen; largest first. */
export function bySubcontractor(rows: readonly EvaluatedRow[]): BreakdownBar[] {
  return breakdown(rows, {
    keyOf: (e) => subcontractorKey(e.row.subcontractor),
    labelOf: (e) => e.row.subcontractor?.trim() || NO_SUBCONTRACTOR,
    configured: [],
    keepEmpty: false,
    sortOthers: byTotalThenLabel,
  });
}

/** Location 2 – Building / Block bars (D4), SD-template rows only (SD, AB); Lists order first, values typed outside the Lists after. */
export function byLocation2(
  rows: readonly EvaluatedRow[],
  settings: ProjectSettings,
): BreakdownBar[] {
  return breakdown(
    rows.filter((e) => hasLocations(e.row.logType)),
    {
      keyOf: (e) => locationKey(e.row.location2),
      labelOf: (e) => e.row.location2?.trim() || LOCATION_NOT_SET,
      configured: settings.locations.location2.map((l) => ({ key: listKey(l), label: l })),
      keepEmpty: false,
      sortOthers: byLabel,
    },
  );
}
