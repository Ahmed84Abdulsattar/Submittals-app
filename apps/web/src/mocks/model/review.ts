import type { ReviewRow } from '@innovo/contracts';
import { promoteAccepted, reviewKeyOfRow, type ReviewDecision } from '@innovo/importer';
import type { ParsedFile } from '../sync/parsed-file';
import type { StoredProject, StoredReviewRow } from '../stored';

/**
 * Rows held for review (D33). The importer reports a row with a Ref but a missing mandatory value in `review` instead of
 * dropping it; here each such row is stored with the admin's decision. A later file's row with the same key (Ref, Rev and
 * a fingerprint of its values) inherits the decision, so a decision holds while the row is unchanged.
 */

export const reviewRowId = (fileId: string, sheet: string, row: number): string =>
  `${fileId}:${sheet}:${row}`;

/** The newest decision (accepted or rejected) per review key. Undecided rows are left out. */
export function decisionMap(rows: readonly StoredReviewRow[]): Map<string, ReviewDecision> {
  const newest = new Map<string, StoredReviewRow>();
  for (const row of rows) {
    if (row.decision === 'PENDING') continue;
    const seen = newest.get(row.key);
    if (seen === undefined || (row.decidedAt ?? '') >= (seen.decidedAt ?? ''))
      newest.set(row.key, row);
  }
  return new Map([...newest].map(([key, row]) => [key, row.decision]));
}

/** The review rows of a freshly read file, each carrying the decision already made on the same row. */
export function storedReviewRows(
  parsed: ParsedFile,
  fileId: string,
  prior: readonly StoredReviewRow[],
): StoredReviewRow[] {
  const decided = new Map<string, StoredReviewRow>();
  for (const row of prior) if (row.decision !== 'PENDING') decided.set(row.key, row);
  return parsed.review.map((r) => {
    const key = reviewKeyOfRow(r);
    const before = decided.get(key);
    return {
      id: reviewRowId(fileId, parsed.sheet, r.row),
      fileId,
      logType: parsed.logType,
      sheet: parsed.sheet,
      rowNumber: Math.max(1, r.row),
      ref: r.ref,
      rev: r.rev,
      missing: [...r.missing],
      key,
      decision: before?.decision ?? 'PENDING',
      decidedBy: before?.decidedBy ?? null,
      decidedAt: before?.decidedAt ?? null,
    };
  });
}

/** The parsed file with the rows an admin accepted promoted to records (flagged with what is missing). */
export function promote(parsed: ParsedFile, rows: readonly StoredReviewRow[]): ParsedFile {
  if (parsed.review.length === 0) return parsed;
  return { ...parsed, records: promoteAccepted(parsed.records, parsed.review, decisionMap(rows)) };
}

export function toReviewRow(project: StoredProject, row: StoredReviewRow): ReviewRow {
  return {
    id: row.id,
    fileId: row.fileId,
    project: { id: project.id, code: project.code, name: project.name },
    logType: row.logType,
    sheet: row.sheet,
    rowNumber: row.rowNumber,
    ref: row.ref,
    rev: row.rev === null ? null : String(row.rev),
    missing: [...row.missing],
    decision: row.decision,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt,
  };
}
