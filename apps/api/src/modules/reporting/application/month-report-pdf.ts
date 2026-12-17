import type { MonthChange, MonthEndSnapshot } from '@innovo/contracts';
import type { StoredReportVersion } from './month-report.ports';

/** What the printed month-end report of one log shows; everything in it is already computed. */
export interface MonthReportDocument {
  readonly project: { readonly code: string; readonly name: string };
  readonly snapshot: MonthEndSnapshot;
  /** The business day the month was closed (`snapshot.closedAt` is an instant in UTC). */
  readonly closedOn: string;
  /** Null for the first closed month. */
  readonly change: MonthChange | null;
  /** Null for a month closed without a written report. */
  readonly written: StoredReportVersion | null;
}

/** Port: draws the report (infrastructure/pdf). */
export abstract class MonthReportPdf {
  /** One log, or several logs of the same project and month: each on pages of its own, the written report once at the end. */
  abstract render(logs: readonly [MonthReportDocument, ...MonthReportDocument[]]): Uint8Array;
}
