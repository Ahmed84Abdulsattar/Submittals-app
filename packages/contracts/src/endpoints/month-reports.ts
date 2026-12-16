import { MonthReportSchema, SaveMonthReportSchema } from '../month-report';
import type { Endpoint } from './types';

const PATH = '/projects/{projectId}/month-reports/{month}';

/** The written month-end report (ADR-0010 A4). Confirming it = closing the month (`.../snapshots/{month}/close`). */
export const MONTH_REPORTS_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'get',
    path: PATH,
    tag: 'Snapshots',
    summary: 'Written month-end report: text, issues of the month, checklist (a draft is seen by admins only)',
    access: 'snapshot:read',
    response: MonthReportSchema,
  },
  {
    method: 'put',
    path: PATH,
    tag: 'Snapshots',
    summary: 'Save the written part (a frozen month needs a reason and keeps the earlier version)',
    access: 'snapshot:close',
    body: SaveMonthReportSchema,
    response: MonthReportSchema,
  },
];
