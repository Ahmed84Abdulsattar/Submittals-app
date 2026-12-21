import type { z } from 'zod';
import { IsoMonthSchema } from './common';
import type { LogType } from './enums';

/**
 * The period of an export (ADR-0031): the whole project (neither month), or whole months from `fromMonth` to `toMonth`
 * inclusive (the same month twice for one month). Both or none; `toMonth` not before `fromMonth` (else 400). The server
 * turns the months into the first and the last day and applies the register's date rule (Date Submitted, or Planned
 * Submission Date for NS rows); the client never sends days.
 */
export const exportPeriodFields = {
  fromMonth: IsoMonthSchema.optional(),
  toMonth: IsoMonthSchema.optional(),
};

export interface ExportPeriod {
  readonly fromMonth?: string | undefined;
  readonly toMonth?: string | undefined;
}

/** Both months or none, in order; `path` names the offending parameter in the 400. */
export function checkExportPeriod(value: ExportPeriod, ctx: z.RefinementCtx): void {
  const { fromMonth, toMonth } = value;
  if ((fromMonth === undefined) !== (toMonth === undefined)) {
    const path = fromMonth === undefined ? 'fromMonth' : 'toMonth';
    ctx.addIssue({ code: 'custom', path: [path], message: 'Send both "fromMonth" and "toMonth", or neither.' });
  } else if (fromMonth !== undefined && toMonth !== undefined && toMonth < fromMonth) {
    ctx.addIssue({ code: 'custom', path: ['toMonth'], message: '"toMonth" must not be before "fromMonth".' });
  }
}

/** "all" (whole project), "2026-01" (one month) or "2026-01_to_2026-03". */
export function exportPeriodLabel({ fromMonth, toMonth }: ExportPeriod): string {
  if (fromMonth === undefined || toMonth === undefined) return 'all';
  return fromMonth === toMonth ? fromMonth : `${fromMonth}_to_${toMonth}`;
}

/** The register export's file name: `i128-SD-2026-01_to_2026-03.xlsx`, `i128-SD-all.xlsx` (the API sends it). */
export function submittalExportFileName(projectCode: string, logType: LogType, period: ExportPeriod): string {
  return `${projectCode}-${logType}-${exportPeriodLabel(period)}.xlsx`;
}

/** The corrections export's file name: `i128-corrections-2026-01.xlsx`, `i128-MS-corrections-all.xlsx`. */
export function correctionExportFileName(projectCode: string, logType: LogType | undefined, period: ExportPeriod): string {
  const log = logType === undefined ? '' : `${logType}-`;
  return `${projectCode}-${log}corrections-${exportPeriodLabel(period)}.xlsx`;
}
