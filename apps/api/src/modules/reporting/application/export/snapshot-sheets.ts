import type { KpiSummary, MonthEndSnapshot, Submittal } from '@innovo/contracts';
import { registerSheets, type SheetData } from './register-sheets';

const percent = (rate: number | null): string =>
  rate === null ? '-' : `${(rate * 100).toFixed(1)} %`;

/** The summary page of a closed month: percent first, count second (docs/05 section 10.9). */
export function summaryLines(snapshot: MonthEndSnapshot): string[] {
  const { tiles, rejection } = snapshot.kpis;
  const tile = (label: string, t: { count: number; rate: number | null }, of: number) =>
    `${label}: ${percent(t.rate)}  (${t.count} of ${of})`;
  return [
    `Month-end report ${snapshot.month} (${snapshot.logType}), version ${snapshot.version}`,
    `Report date ${snapshot.reportDate}. Closed ${snapshot.closedAt.slice(0, 10)} by ${snapshot.closedBy.name}.`,
    snapshot.reason === null ? '' : `Reason: ${snapshot.reason}`,
    '',
    `Total submittals: ${tiles.total}`,
    tile('Approved (A+B)', tiles.approved, tiles.total),
    tile('Under review (UR)', tiles.underReview, tiles.total),
    tile('Revise / Rejected (C+D)', tiles.reviseOrRejected, tiles.total),
    tile('Overdue w/ consultant', tiles.overdue, snapshot.kpis.bases.withConsultant),
    tile('Late vs plan', tiles.lateVsPlan, snapshot.kpis.bases.notSubmitted),
    `Rejection target ${percent(rejection.target)}: ${rejection.met === null ? '-' : rejection.met ? 'met' : 'not met'}`,
  ];
}

const progressSheet = (snapshot: MonthEndSnapshot): SheetData => ({
  name: 'Progress',
  header: ['Month', 'Submitted', 'Approved', 'Cumulative approval %'],
  rows: snapshot.monthlyProgress.months.map((m) => [
    m.month,
    m.submitted,
    m.approved,
    percent(m.cumulativeApprovalRate),
  ]),
});

const subcontractorsSheet = (snapshot: MonthEndSnapshot): SheetData => ({
  name: 'Subcontractors',
  header: [
    'Subcontractor',
    'Total',
    'Approved',
    'Under review',
    'Revise / Rejected',
    'Overdue',
    'Approval rate',
  ],
  rows: snapshot.subcontractors.map((s) => [
    s.name,
    s.total,
    s.approved,
    s.underReview,
    s.reviseOrRejected,
    s.overdue,
    percent(s.approvalRate),
  ]),
});

const summarySheet = (snapshot: MonthEndSnapshot, kpis: KpiSummary): SheetData => ({
  name: 'Summary',
  header: ['Figure'],
  rows: [
    ...summaryLines(snapshot).map((l) => [l]),
    ...kpis.byDiscipline.map((b) => [
      `${b.label}: ${b.total} (approved ${percent(b.approved.rate)})`,
    ]),
  ],
});

/** The sheets of a closed month's workbook: summary, subcontractors, progress, then the frozen rows. */
export function snapshotSheets(
  snapshot: MonthEndSnapshot,
  rows: readonly Submittal[],
  kpis: KpiSummary,
): SheetData[] {
  return [
    summarySheet(snapshot, kpis),
    subcontractorsSheet(snapshot),
    progressSheet(snapshot),
    ...registerSheets(rows),
  ];
}
