import { payloadHashOf, type ReviewRow } from '../unified/review';
import { recordKey, toRecords, type LegacyRow } from './combine-rows';
import type { LegacyProfile } from './legacy-types';

/** A source row with what it lacks: `missing` empty = complete (it has a Date Submitted cell). */
export interface LegacySource extends LegacyRow {
  readonly missing: readonly string[];
}

export interface LegacySplit {
  readonly records: LegacyRow[];
  readonly review: ReviewRow[];
  /** Source rows behind the records and behind the review rows. */
  readonly recordSourceRows: number;
  readonly reviewSourceRows: number;
}

interface Group {
  complete: boolean;
  rows: number;
  missing: string[];
}

function groupsOf(sources: readonly LegacySource[], key: (s: LegacySource) => string): Map<string, Group> {
  const groups = new Map<string, Group>();
  for (const s of sources) {
    const g = groups.get(key(s)) ?? { complete: false, rows: 0, missing: [] };
    g.rows += 1;
    if (s.missing.length === 0) g.complete = true;
    for (const m of s.missing) if (!g.missing.includes(m)) g.missing.push(m);
    groups.set(key(s), g);
  }
  return groups;
}

function reviewRowOf(row: LegacyRow, missing: readonly string[]): ReviewRow {
  const { data, warnings } = row;
  return { row: data.sourceRow ?? 0, ref: data.submittalRef, rev: data.rev, reason: 'MISSING_MANDATORY', missing, data, warnings, hash: payloadHashOf(data) };
}

/**
 * D33 for old-format logs. Shop Drawing rows are combined per Ref + Rev FIRST (Q11); the submittal is held for review only
 * when none of its drawings has a Date Submitted (the date comes from the drawings that have one; every drawing stays in
 * the per-drawing list). Material rows are 1:1: a row without a Date Submitted is held for review. A review row is read as
 * written: accepted, it is imported with the missing values empty.
 */
export function splitForReview(profile: LegacyProfile, sources: readonly LegacySource[]): LegacySplit {
  const sd = profile.logType === 'SD';
  const keyOf = (data: LegacyRow['data']): string => (sd ? recordKey(data) : `${data.sourceRow ?? 0}`);
  const groups = groupsOf(sources, (s) => keyOf(s.data));
  const records: LegacyRow[] = [];
  const review: ReviewRow[] = [];
  let recordSourceRows = 0;
  let reviewSourceRows = 0;
  for (const row of sd ? toRecords(profile, sources) : sources) {
    const group = groups.get(keyOf(row.data)) ?? { complete: true, rows: 1, missing: [] };
    if (group.complete) {
      records.push({ data: row.data, warnings: row.warnings });
      recordSourceRows += group.rows;
    } else {
      review.push(reviewRowOf(row, group.missing));
      reviewSourceRows += group.rows;
    }
  }
  return { records, review, recordSourceRows, reviewSourceRows };
}
