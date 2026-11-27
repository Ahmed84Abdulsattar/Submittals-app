import type { RowWarning, SubmittalRowData } from '@innovo/domain';
import { withRowKeys } from './duplicates';

/**
 * D33: a row that has a Submittal Ref. No. but lacks another mandatory value is not dropped: it is held for review.
 * It is not counted until an admin accepts it; then it is imported as written (missing values stay empty).
 */
export interface ReviewRow {
  readonly row: number;
  readonly ref: string;
  /** The Rev. as read; null when the cell is empty (an accepted row is stored as Rev 0). */
  readonly rev: number | null;
  readonly reason: 'MISSING_MANDATORY' | 'FORMULA_ERROR_IN_MANDATORY';
  /** Header texts of the missing / failing mandatory fields. */
  readonly missing: readonly string[];
  /** The row as it would be imported. */
  readonly data: SubmittalRowData;
  readonly warnings: readonly RowWarning[];
  /** Fingerprint of the values (not of the row's position): a decision holds while the row is unchanged. */
  readonly hash: string;
}

export type ReviewDecision = 'PENDING' | 'ACCEPTED' | 'REJECTED';

/** cyrb53: a small, dependency-free 53-bit hash that behaves the same in the browser and in Node. */
function cyrb53(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

function sortedKeys(_key: string, value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
}

/** Fingerprint of the values of a row, whatever its position in the file. */
export function payloadHashOf(data: SubmittalRowData): string {
  return cyrb53(JSON.stringify({ ...data, sourceRow: null, sourceFileId: null }, sortedKeys));
}

/** The key a stored decision is found by: Ref (case-insensitive) + Rev + fingerprint. */
export const reviewKeyOf = (ref: string, rev: number | null, hash: string): string => `${ref.toLowerCase()}|${rev ?? ''}|${hash}`;

export const reviewKeyOfRow = (row: Pick<ReviewRow, 'ref' | 'rev' | 'hash'>): string => reviewKeyOf(row.ref, row.rev, row.hash);

/** A record of a file (structurally an `ImportedRecord`; declared here so this module does not import read-log). */
export interface FileRecordLike {
  readonly data: SubmittalRowData;
  readonly rowKey: string;
  readonly warnings: readonly RowWarning[];
}

/** An accepted row as a record: it carries the missing fields so the register can flag it. */
export interface AcceptedRecord extends FileRecordLike {
  readonly missingFields?: readonly string[];
}

/**
 * Accepted review rows become records (flagged with what is missing) next to the complete ones, in file order, with row keys
 * assigned over all of them. `decisions` maps `reviewKeyOfRow` to the stored decision; anything else stays pending.
 */
export function promoteAccepted(
  records: readonly FileRecordLike[],
  review: readonly ReviewRow[],
  decisions: ReadonlyMap<string, ReviewDecision>,
): AcceptedRecord[] {
  const accepted = review.filter((r) => decisions.get(reviewKeyOfRow(r)) === 'ACCEPTED');
  if (accepted.length === 0) return [...records];
  const own = records.map((r) => ({ data: r.data, warnings: r.warnings.filter((w) => w.code !== 'DUPLICATE_REF_REV'), missing: undefined as readonly string[] | undefined }));
  const added = accepted.map((r) => ({ data: r.data, warnings: r.warnings, missing: r.missing as readonly string[] | undefined }));
  const all = [...own, ...added].sort((a, b) => (a.data.sourceRow ?? 0) - (b.data.sourceRow ?? 0));
  return withRowKeys(all).map(({ missing, ...record }) => (missing === undefined ? record : { ...record, missingFields: missing }));
}
