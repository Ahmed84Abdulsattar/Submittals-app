/**
 * Retention of the file history (database review N2, system review M5): every SharePoint version is a source file of its
 * own with its sync runs, row warnings, skipped rows and review rows, so the history of replaced and refused versions is
 * forgotten after a while. Pure rule; the facts are read in the database.
 */
import { MS_PER_DAY } from '@innovo/domain';

/** How long a replaced or refused file stays after its last use. */
export const FILE_HISTORY_KEEP_DAYS = 90;

/** The statuses a file may be forgotten in; never ACTIVE, MISSING or PENDING (waiting). */
export const PRUNABLE_FILE_STATUSES = ['SUPERSEDED', 'REJECTED'] as const;

/** What the rule needs to know about one replaced or refused file. */
export interface FileRetentionFacts {
  readonly status: string;
  /** UNIFIED or LEGACY (row source). */
  readonly source: string;
  /** SHAREPOINT, UPLOAD or LEGACY_UPLOAD. */
  readonly origin: string;
  /** The newest of: the file's last change (replaced / refused / undone) and the start or end of any of its runs. */
  readonly lastActivityAt: Date;
  /** The newest file of its log or of its SharePoint item, or the file of the newest real run of its log (lists rely on these). */
  readonly newest: boolean;
  /** One of the two newest applied files of its log: undo and delete go back to it (PreviousFile). */
  readonly undoTarget: boolean;
  /** A run of the file is still running or waits for Confirm / Reject, or one of its holds is undecided. */
  readonly undecided: boolean;
  /** Submittal rows point at the file or at one of its runs (source, last sync, removed by, retired by). */
  readonly referencedByRows: boolean;
  /** Another file names it (a legacy re-upload's replaced file) or names one of its runs. */
  readonly referencedByFiles: boolean;
  /** It holds an accepted / rejected review row whose decision no file in use or waiting carries (decisions are reused). */
  readonly holdsOnlyCopyOfDecision: boolean;
}

/** Start of the window that is kept: files last used before it may go. */
export const fileHistoryCutoff = (now: Date): Date => new Date(now.getTime() - FILE_HISTORY_KEEP_DAYS * MS_PER_DAY);

const prunableStatus = (status: string): boolean => (PRUNABLE_FILE_STATUSES as readonly string[]).includes(status);
const isLegacy = (facts: FileRetentionFacts): boolean => facts.source === 'LEGACY' || facts.origin === 'LEGACY_UPLOAD';

/**
 * A file is forgotten only when it was replaced or refused over FILE_HISTORY_KEEP_DAYS ago, is not a legacy file (their
 * history is the old-format log, ADR-0011), is not one the lists, undo or a decision still need, and nothing points at it.
 */
export function mayForgetFile(facts: FileRetentionFacts, cutoff: Date): boolean {
  if (!prunableStatus(facts.status) || isLegacy(facts)) return false;
  if (facts.lastActivityAt.getTime() >= cutoff.getTime()) return false;
  if (facts.newest || facts.undoTarget || facts.undecided) return false;
  return !facts.referencedByRows && !facts.referencedByFiles && !facts.holdsOnlyCopyOfDecision;
}
