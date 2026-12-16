import type { LogType, RevisionState, Status } from '../codes';
import type { CorrectedField } from '../corrections/types';
import type { IsoDate, IsoMonth } from '../dates';
import type { Classification } from '../evaluate/types';
import type { KpiSummary, MonthlyProgress, SubcontractorKpis } from '../kpi/types';
import type { SubmittalRowData } from '../submittal';

/** Source file version a row was read from (shown with Overdue Days: "as of the file saved at …"). */
export interface SourceFileStamp {
  readonly id: string;
  readonly eTag: string | null;
  /** ISO timestamp of the file's last save. */
  readonly lastSavedAt: string | null;
}

/** A latest-revision row as frozen at closing time: effective values, plus the Excel value of every corrected field. */
export interface SnapshotRow {
  readonly rowKey: string;
  /** Effective values (TM corrections applied). */
  readonly row: SubmittalRowData;
  readonly revisionState: RevisionState;
  readonly status: Status | null;
  readonly classification: Classification;
  /** Effective Overdue Days for the report date (Excel as read, or calculated for legacy rows). */
  readonly overdueDays: number;
  /** Empty when nothing was corrected ("corrected in app" badge otherwise). */
  readonly corrections: readonly CorrectedField[];
  readonly sourceFile: SourceFileStamp | null;
}

/**
 * Content of a frozen month-end report for one project + log type + month (ADR-0010 as amended A1–A3).
 * Built once by `buildMonthEndSnapshot`; never recomputed. Report date = last day of the month.
 */
export interface MonthEndSnapshot {
  readonly logType: LogType;
  readonly month: IsoMonth;
  readonly reportDate: IsoDate;
  /** Target in force at closing time. */
  readonly rejectionTarget: number;
  readonly reviewDaysRev0: number;
  readonly reviewDaysResubmission: number;
  /** Summary part (rates next to counts). */
  readonly kpis: KpiSummary;
  /** Detail part (counts as in Excel). */
  readonly subcontractors: readonly SubcontractorKpis[];
  readonly monthlyProgress: MonthlyProgress;
  readonly rows: readonly SnapshotRow[];
}

/** CLOSE = confirmed by an admin; AUTO = frozen by the system after the confirm days; RECLOSE = a new version (admin + reason);
 * BASELINE = an old month closed together with others when the app went live, from the log as it was that day (admin + reason). */
export type MonthCloseTrigger = 'CLOSE' | 'AUTO' | 'BASELINE' | 'RECLOSE';

/** A stored, append-only version of a closed month. The store assigns the audit fields. */
export interface MonthEndSnapshotVersion extends MonthEndSnapshot {
  readonly projectId: string;
  readonly version: number;
  /** ISO timestamp. */
  readonly closedAt: string;
  /** Null when the system froze the month (AUTO). */
  readonly closedBy: string | null;
  readonly trigger: MonthCloseTrigger;
  /** Required for RECLOSE and BASELINE. */
  readonly reason: string | null;
}
