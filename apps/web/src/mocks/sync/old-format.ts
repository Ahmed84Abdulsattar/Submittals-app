import type { LogType, SyncRun, WaitingFileInfo } from '@innovo/contracts';
import { countLatest } from '@innovo/domain';
import type { StoredFile, StoredRow } from '../stored';

/**
 * The old-format log that the first current-template file puts aside, and its way back (ADR-0011 A4). Same figures and
 * words as the backend (`OldFormatLog`, files.presenter).
 */

export interface OldFormatCounts {
  readonly rows: number;
  readonly submittals: number;
}

/** The old-format data a log runs on: every revision (rows) and the latest ones (submittals). */
export function oldFormatIn(rows: readonly StoredRow[], logType: LogType): OldFormatCounts {
  const live = rows.filter(
    (r) =>
      r.data.logType === logType &&
      r.data.source === 'LEGACY' &&
      !r.data.retired &&
      r.removedAt === null,
  );
  return { rows: live.length, submittals: countLatest(live.map((r) => r.data)) };
}

/** Why a held file waits and what confirming it does. */
export function waitingOf(run: SyncRun): WaitingFileInfo {
  const switched = run.holds.find((h) => h.code === 'LEGACY_SWITCH');
  return {
    holds: run.holds,
    rows: run.counts.rows - run.counts.skipped,
    submittals: run.counts.submittals ?? null,
    oldFormat:
      switched === undefined
        ? null
        : {
            rows: switched.legacyRowsToRetire ?? 0,
            submittals: run.counts.oldFormatSubmittals ?? null,
          },
  };
}

const submittalsOf = (n: number): string =>
  `${n.toLocaleString('en-GB')} ${n === 1 ? 'submittal' : 'submittals'}`;

/** Undo, delete: which file is used again. `oldFormat` is set when that is the old-format log. */
export const backText = (
  leaving: StoredFile,
  restored: StoredFile,
  oldFormat: OldFormatCounts | null,
): string =>
  oldFormat === null
    ? `The previous file ${restored.fileName} will be used again.`
    : `The old-format log ${restored.fileName} will be used again, with its ${submittalsOf(oldFormat.submittals)}. The project's name, review days and lists stay as ${leaving.fileName} set them.`;

/** Use again: the old-format log in use leaves once more. */
export const asideText = (current: StoredFile, oldFormat: OldFormatCounts): string =>
  ` The old-format log ${current.fileName} with its ${submittalsOf(oldFormat.submittals)} is put aside again (kept as history).`;
