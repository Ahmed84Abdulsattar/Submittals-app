import type { CountWithRate, MonthEndSnapshot, Submittal } from '@innovo/contracts';
import type { CellValue, ColumnSpec, MetaLine, SheetSpec } from '@innovo/importer';
import { LOG_NAMES, exportMeta, registerSheets, type ExportedProject } from '../../../submittals';
import { dateText, monthText } from './format';

/**
 * The sheets of a closed month's workbook: the frozen figures as they were closed, never recomputed. Rates are the
 * unrounded fractions of packages/domain written as Excel percentages; counts stay numbers (docs/05 section 10.9:
 * percent first, count second in the summary).
 */

const percent: ColumnSpec = { kind: 'percent' };
const whole: ColumnSpec = { kind: 'int' };
const label: ColumnSpec = { kind: 'text' };

/** "i128 · Shop Drawings · October 2026 month-end report" */
export const snapshotTitle = (code: string, snapshot: MonthEndSnapshot): string =>
  `${code} · ${LOG_NAMES[snapshot.logType]} · ${monthText(snapshot.month)} month-end report`;

const TRIGGERS: Readonly<Record<MonthEndSnapshot['trigger'], string>> = {
  CLOSE: 'confirmed',
  AUTO: 'frozen automatically',
  BASELINE: 'reconstructed at go-live',
  RECLOSE: 're-closed',
};

/** Version, report date, closing and reason (`closedOn`: the business day it was closed). */
export function closingLines(snapshot: MonthEndSnapshot, closedOn: string): MetaLine[] {
  const by = snapshot.closedBy === null ? 'Automatically (nobody confirmed in time)' : snapshot.closedBy.name;
  return [
    { label: 'Version', value: `${snapshot.version} (${TRIGGERS[snapshot.trigger]})` },
    { label: 'Report date', value: new Date(`${snapshot.reportDate}T00:00:00.000Z`), kind: 'date' },
    { label: 'Closed', value: new Date(snapshot.closedAt) },
    { label: 'Closed by', value: by },
    ...(snapshot.trigger === 'BASELINE' ? [{ label: 'Note', value: `Reconstructed at go-live from the log as it was on ${dateText(closedOn)}.` }] : []),
    ...(snapshot.reason === null ? [] : [{ label: 'Reason', value: snapshot.reason }]),
  ];
}

/** Every line above the summary: project, log, month, closing, export and Excel times. */
export function snapshotMeta(project: ExportedProject, snapshot: MonthEndSnapshot, closedOn: string, exportedAt: Date): MetaLine[] {
  const saved = snapshot.kpis.fileLastSavedAt;
  return exportMeta({
    project,
    logType: snapshot.logType,
    period: monthText(snapshot.month),
    details: closingLines(snapshot, closedOn),
    exportedAt,
    lastSavedAt: saved === null ? null : new Date(saved),
  });
}

/** A rate as the frozen fraction (a percent cell); the app's dash when its base is 0. */
const rateCell = (rate: number | null): CellValue => rate ?? '–';

const tileRow = (name: string, t: CountWithRate, of: number): CellValue[] => [name, rateCell(t.rate), t.count, of];

/** The summary tiles, the rejection target and the approval by discipline: Figure, Rate, Count, Of. */
export function summaryRows(snapshot: MonthEndSnapshot): CellValue[][] {
  const { tiles, rejection, bases, byDiscipline } = snapshot.kpis;
  const met = rejection.met === null ? '' : rejection.met ? ' (met)' : ' (not met)';
  return [
    ['Total submittals', null, tiles.total, null],
    tileRow('Approved (A+B)', tiles.approved, tiles.total),
    tileRow('Under review (UR)', tiles.underReview, tiles.total),
    tileRow('Revise / Rejected (C+D)', tiles.reviseOrRejected, tiles.total),
    tileRow('Overdue w/ consultant', tiles.overdue, bases.withConsultant),
    tileRow('Late vs plan', tiles.lateVsPlan, bases.notSubmitted),
    [`Rejection target${met}`, rateCell(rejection.target), null, null],
    ...byDiscipline.map((b) => tileRow(`Approved: ${b.label}`, b.approved, b.total)),
  ];
}

const summarySheet = (snapshot: MonthEndSnapshot): SheetSpec => ({
  name: 'Summary',
  layout: 'summary',
  header: ['Figure', 'Rate', 'Count', 'Of'],
  columns: [label, percent, whole, whole],
  rows: summaryRows(snapshot),
});

const subcontractorsSheet = (snapshot: MonthEndSnapshot): SheetSpec => ({
  name: 'Subcontractors',
  header: ['Subcontractor', 'Total', 'Approved', 'Under review', 'Revise / Rejected', 'Overdue', 'Approval rate'],
  columns: [label, whole, whole, whole, whole, whole, percent],
  frozenColumns: 1,
  rows: snapshot.subcontractors.map((s) => [s.name, s.total, s.approved, s.underReview, s.reviseOrRejected, s.overdue, rateCell(s.approvalRate)]),
});

/** A month 'YYYY-MM' as its first day (a real date Excel sorts), shown "Oct 2026". */
const monthCell = (month: string): Date => new Date(`${month}-01T00:00:00.000Z`);

const progressSheet = (snapshot: MonthEndSnapshot): SheetSpec => ({
  name: 'Progress',
  header: ['Month', 'Submitted', 'Approved', 'Cumulative submitted', 'Cumulative approved', 'Cumulative approval %'],
  columns: [{ kind: 'date', format: 'mmm yyyy' }, whole, whole, whole, whole, percent],
  rows: snapshot.monthlyProgress.months.map((m) => [
    monthCell(m.month),
    m.submitted,
    m.approved,
    m.cumulativeSubmitted,
    m.cumulativeApproved,
    rateCell(m.cumulativeApprovalRate),
  ]),
});

/** The sheets of a closed month's workbook: summary, subcontractors, progress, then the frozen rows. */
export function snapshotSheets(snapshot: MonthEndSnapshot, rows: readonly Submittal[]): SheetSpec[] {
  return [summarySheet(snapshot), subcontractorsSheet(snapshot), progressSheet(snapshot), ...registerSheets(rows)];
}
