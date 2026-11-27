import type { KpiCategory, LogType, RevisionState, Status } from '../codes';
import type { IsoDate } from '../dates';
import type { SubmittalRowData } from '../submittal';
import type { RowWarning } from '../warnings';

/** Discipline / category / group of a row, derived from Category (SD) or Material Item (MS) via Lists. */
export interface Classification {
  /** Discipline code, "?" when unknown. */
  readonly discipline: string;
  /** Category name (SD input; MS via the material item), "?" when unknown. */
  readonly category: string;
  /** Group name, "?" when unknown. */
  readonly group: string;
  readonly groupCode: string | null;
}

/**
 * A row with every calculated column of the template, computed by `evaluateRows` for a report date (`today`).
 * Rules run on effective values (corrections applied first, ADR-0012).
 */
export interface EvaluatedRow {
  readonly row: SubmittalRowData;
  readonly revisionState: RevisionState;
  /** null = neither code nor dates: the row is imported but not counted. */
  readonly status: Status | null;
  readonly kpiCategory: KpiCategory | null;
  readonly classification: Classification;
  /** Review days that apply (Rev 0 / resubmission). */
  readonly reviewPeriod: number;
  readonly dueDate: IsoDate | null;
  readonly daysUnderReview: number | null;
  readonly submissionDelay: number | null;
  /** Excel value (unified) or calculated for the report date (legacy). */
  readonly overdueDays: number;
  /** Submitted and not returned: the population the Excel Overdue Days formula applies to (D13). */
  readonly withConsultant: boolean;
  readonly overdue: boolean;
  readonly lateVsPlan: boolean;
  readonly clearCopyReminder: boolean;
  readonly warnings: readonly RowWarning[];
}

/** Inclusive date range (D5). Either bound may be open. */
export interface DateRange {
  readonly from: IsoDate | null;
  readonly to: IsoDate | null;
}

/**
 * Dashboard filters (docs/05 §6). An absent or empty list = no filter on that dimension. Values are compared
 * trimmed and case-insensitively; blank subcontractor = "(none)", blank Location 2 = "(not set)".
 */
export interface KpiFilter {
  readonly logTypes?: readonly LogType[];
  readonly disciplines?: readonly string[];
  readonly groups?: readonly string[];
  readonly categories?: readonly string[];
  readonly subcontractors?: readonly string[];
  /** SD only; MS rows never match a location filter. */
  readonly location1?: readonly string[];
  readonly location2?: readonly string[];
  readonly location3?: readonly string[];
  readonly dateRange?: DateRange;
}
