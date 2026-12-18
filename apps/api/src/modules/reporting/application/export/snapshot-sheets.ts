import type { MonthEndSnapshot, Submittal } from '@innovo/contracts';
import type { SheetSpec } from '@innovo/importer';
import { registerSheets } from '../../../submittals';

const percent = (rate: number | null): string =>
  rate === null ? '-' : `${(rate * 100).toFixed(1)} %`;

/** The summary page of a closed month (`closedOn`: the business day it was closed): percent first, count second (docs/05 section 10.9). */
export function summaryLines(snapshot: MonthEndSnapshot, closedOn: string): string[] {
  const { tiles, rejection } = snapshot.kpis;
  const tile = (label: string, t: { count: number; rate: number | null }, of: number) =>
    `${label}: ${percent(t.rate)}  (${t.count} of ${of})`;
  return [
    `Month-end report ${snapshot.month} (${snapshot.logType}), version ${snapshot.version}`,
    `Report date ${snapshot.reportDate}. Closed ${closedOn} ${snapshot.closedBy === null ? 'automatically' : `by ${snapshot.closedBy.name}`}.`,
    ...(snapshot.trigger === 'BASELINE' ? [`Reconstructed at go-live from the log as it was on ${closedOn}.`] : []),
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

const progressSheet = (snapshot: MonthEndSnapshot): SheetSpec => ({
  name: 'Progress',
  header: ['Month', 'Submitted', 'Approved', 'Cumulative approval %'],
  rows: snapshot.monthlyProgress.months.map((m) => [
    m.month,
    m.submitted,
    m.approved,
    percent(m.cumulativeApprovalRate),
  ]),
});

const subcontractorsSheet = (snapshot: MonthEndSnapshot): SheetSpec => ({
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

const summarySheet = (snapshot: MonthEndSnapshot, closedOn: string): SheetSpec => ({
  name: 'Summary',
  header: ['Figure'],
  rows: [
    ...summaryLines(snapshot, closedOn).map((l) => [l]),
    ...snapshot.kpis.byDiscipline.map((b) => [
      `${b.label}: ${b.total} (approved ${percent(b.approved.rate)})`,
    ]),
  ],
});

/** The sheets of a closed month's workbook: summary, subcontractors, progress, then the frozen rows. */
export function snapshotSheets(
  snapshot: MonthEndSnapshot,
  rows: readonly Submittal[],
  closedOn: string,
): SheetSpec[] {
  return [
    summarySheet(snapshot, closedOn),
    subcontractorsSheet(snapshot),
    progressSheet(snapshot),
    ...registerSheets(rows),
  ];
}
