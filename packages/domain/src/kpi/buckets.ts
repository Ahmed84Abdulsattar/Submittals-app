import { LOCATION_NOT_SET, NO_SUBCONTRACTOR, UNKNOWN_CLASSIFICATION } from '../codes';
import { locationKey } from '../evaluate/filter';
import type { EvaluatedRow } from '../evaluate/types';
import { hasLocations, type ProjectSettings } from '../project';
import { listKey } from '../rules/classification';
import type { DigestBucket, SubcontractorBucket } from './digest';
import { addRow, emptyTally, toBar, type Tally } from './tally';
import type { BreakdownBar } from './types';

/**
 * The one way rows are counted by a dimension and laid out as bars (docs/05 section 5): the digest of a log and the
 * results read from it both use these, so a bar is built the same way whatever path the figures take (ADR-0030).
 */

type Read = (e: EvaluatedRow) => string;

/** One bucket per key in first-seen order, labelled by its first row. */
export function bucketsOf(rows: readonly EvaluatedRow[], keyOf: Read, labelOf: Read): DigestBucket[] {
  const buckets = new Map<string, { label: string; tally: Tally }>();
  for (const e of rows) {
    const key = keyOf(e);
    const bucket = buckets.get(key) ?? { label: labelOf(e), tally: emptyTally() };
    addRow(bucket.tally, e);
    buckets.set(key, bucket);
  }
  return [...buckets].map(([key, bucket]) => ({ key, ...bucket }));
}

/** Buckets of a classification (discipline, group, category): case and spacing ignored, labelled as first written. */
export const classifiedBuckets = (rows: readonly EvaluatedRow[], read: Read): DigestBucket[] =>
  bucketsOf(rows, (e) => listKey(read(e)), read);

/** Buckets of a location column: Shop Drawing template rows only; blank = "(not set)". */
export const locationBuckets = (rows: readonly EvaluatedRow[], read: (e: EvaluatedRow) => string | null): DigestBucket[] =>
  bucketsOf(
    rows.filter((e) => hasLocations(e.row.logType)),
    (e) => locationKey(read(e)),
    (e) => read(e)?.trim() || LOCATION_NOT_SET,
  );

/** The name as written on the row (trimmed); blank = "(none)". */
export const spellingOf: Read = (e) => e.row.subcontractor?.trim() || NO_SUBCONTRACTOR;
/** The merged name, else the spelling (D2, ADR-0015 A2). */
export const subcontractorLabel: Read = (e) => e.subcontractor.mergedName ?? spellingOf(e);

interface Names {
  mergedName: string | null;
  spellings: Map<string, number>;
}

/** Per subcontractor key: the merged name last seen and the rows of each spelling, in first-seen order. */
export function namesOf(rows: readonly EvaluatedRow[]): Map<string, Names> {
  const names = new Map<string, Names>();
  for (const e of rows) {
    const entry = names.get(e.subcontractor.key) ?? { mergedName: null, spellings: new Map<string, number>() };
    entry.mergedName = e.subcontractor.mergedName;
    entry.spellings.set(spellingOf(e), (entry.spellings.get(spellingOf(e)) ?? 0) + 1);
    names.set(e.subcontractor.key, entry);
  }
  return names;
}

/** The counted rows by subcontractor, with their merged name and spellings. */
export function subcontractorBuckets(counted: readonly EvaluatedRow[]): SubcontractorBucket[] {
  const names = namesOf(counted);
  return bucketsOf(counted, (e) => e.subcontractor.key, subcontractorLabel).map((bucket) => {
    const entry = names.get(bucket.key);
    return { ...bucket, mergedName: entry?.mergedName ?? null, spellings: [...(entry?.spellings ?? [])] };
  });
}

type Order = (a: DigestBucket, b: DigestBucket) => number;

/** How the bars of one dimension are laid out: the Lists entries first, in their order, then what else the rows hold. */
export interface Layout {
  readonly configured: readonly { readonly key: string; readonly label: string }[];
  readonly keepEmpty: boolean;
  readonly sortOthers: Order;
}

const byLabel: Order = (a, b) => a.label.localeCompare(b.label);
const byTotalThenLabel: Order = (a, b) => b.tally.total - a.tally.total || byLabel(a, b);
/** Placeholders ("?", "(none)", "(not set)") go last. */
const PLACEHOLDERS = [UNKNOWN_CLASSIFICATION, NO_SUBCONTRACTOR, LOCATION_NOT_SET].map((p) => p.toLowerCase());
const placeholder = (b: DigestBucket): number => Number(PLACEHOLDERS.includes(b.key));

/** 100 %-stacked bars of the rows these buckets were counted from. */
export function barsOf(buckets: readonly DigestBucket[], layout: Layout): BreakdownBar[] {
  const listed = new Map(layout.configured.map((c) => [c.key, c.label] as const));
  const found = new Map(buckets.map((b) => [b.key, b] as const));
  const configured: DigestBucket[] = [...listed].map(([key, label]) => ({ key, label, tally: found.get(key)?.tally ?? emptyTally() }));
  const others = buckets.filter((b) => !listed.has(b.key)).sort((a, b) => placeholder(a) - placeholder(b) || layout.sortOthers(a, b));
  return [...configured, ...others]
    .filter((b) => layout.keepEmpty || b.tally.total > 0)
    .map((b) => toBar(b.key, b.label, b.tally));
}

function uniqueBy<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(keyOf(item)) && Boolean(seen.add(keyOf(item))));
}

/** Subcontractor bars (D2): no Lists entry, largest first. */
export const SUBCONTRACTOR_LAYOUT: Layout = { configured: [], keepEmpty: false, sortOthers: byTotalThenLabel };

const listed = (values: readonly string[]): Layout['configured'] => values.map((v) => ({ key: listKey(v), label: v }));

/** The layouts of the project's Lists: disciplines and groups keep their empty entries, the others do not. */
export function layoutsOf(settings: ProjectSettings): Record<'discipline' | 'group' | 'category' | 'location1' | 'location2', Layout> {
  const groups = uniqueBy(settings.categories, (c) => listKey(c.group)).map((c) => c.group);
  return {
    discipline: { configured: listed(settings.disciplines.map((d) => d.code)), keepEmpty: true, sortOthers: byLabel },
    group: { configured: listed(groups), keepEmpty: true, sortOthers: byLabel },
    category: { configured: listed(settings.categories.map((c) => c.name)), keepEmpty: false, sortOthers: byLabel },
    location1: { configured: listed(settings.locations.location1), keepEmpty: false, sortOthers: byLabel },
    location2: { configured: listed(settings.locations.location2), keepEmpty: false, sortOthers: byLabel },
  };
}
