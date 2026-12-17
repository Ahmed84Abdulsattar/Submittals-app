import type {
  FileRejection,
  FileWarning,
  ImportedRecord,
  ProjectHeader,
  ReferenceLists,
  ReviewRow,
  SkippedRow,
} from '@innovo/importer';
import type { LogType } from '@innovo/contracts';
import type { DashboardValues, RowWarning } from '@innovo/domain';

/**
 * What either importer (unified or legacy) hands over, in one shape, so the sync service has a single apply path.
 * The importers are pure: they read bytes and report; storing the result is the service's job.
 */
export interface ParsedFile {
  readonly source: 'UNIFIED' | 'LEGACY';
  readonly logType: LogType;
  /** Mapping profile that read the file (`unified-sd`, `legacy-i128-sd-v1`...). */
  readonly profileId: string | null;
  readonly templateVersion: string | null;
  readonly sheet: string;
  /** The header cells (unified files only). */
  readonly project: ProjectHeader | null;
  readonly records: readonly ImportedRecord[];
  readonly skipped: readonly SkippedRow[];
  /** D33: rows with a Ref but a missing mandatory value, held until an admin decides (unified files only). */
  readonly review: readonly ReviewRow[];
  readonly warnings: readonly RowWarning[];
  readonly fileWarnings: readonly FileWarning[];
  readonly rejection: FileRejection | null;
  readonly lists: ReferenceLists | null;
  /** When the file was last saved. */
  readonly fileLastSaved: string | null;
  /** The totals saved on the file's Dashboard sheet (ADR-0027); null for an old-format file. */
  readonly dashboard: DashboardValues | null;
  readonly normalisedStatuses: number;
  /** Legacy only: rows dropped as MEP. */
  readonly mepExcluded: number;
}
