import type { CountWithRate, MonthChange, MonthEndSnapshot, MonthReportIssue, SubcontractorKpis } from '@innovo/contracts';
import { LOG_NAMES, changeText, countText, dateText, figureText, monthText, percentText } from '../../application/export/format';
import { MONTH_FIGURE_LABELS, REPORT_PARTS } from '../../application/export/report-sheets';
import type { MonthReportDocument } from '../../application/month-report-pdf';
import type { StoredReportVersion } from '../../application/month-report.ports';
import { CONTENT, PAGE } from './canvas';
import type { PdfDocument } from './document';
import { drawTable } from './table';

const BAND = 124;
const TILE = { height: 58, gap: 10, columns: 3 } as const;
/** The Excel export of the month lists every subcontractor. */
const SUBCONTRACTORS = 15;

/** The slate band with the logo, then the project and how the month was closed. */
export function drawHead(doc: PdfDocument, { project, snapshot, closedOn }: MonthReportDocument): void {
  const band = { x: 0, y: 0, width: PAGE.width, height: BAND };
  const note = { size: 9, color: 'muted' } as const;
  doc.canvas.rect(band, 'slate');
  doc.canvas.circles(band, PAGE.width - 70, BAND / 2, 14, 'aqua');
  doc.canvas.logo(PAGE.margin, 28, 92);
  doc.canvas.text('Month-end report', PAGE.margin, 84, { size: 20, weight: 'semibold', color: 'white' });
  doc.canvas.text(`${monthText(snapshot.month)} · ${LOG_NAMES[snapshot.logType]}`, PAGE.margin, 104, { size: 11, color: 'aqua' });
  doc.y = BAND + 16;
  doc.paragraph(`${project.code} · ${project.name}`, { size: 15, weight: 'semibold' });
  const closedBy = snapshot.closedBy === null ? 'automatically' : `by ${snapshot.closedBy.name}`;
  doc.paragraph([`Report date ${dateText(snapshot.reportDate)}`, `Version ${snapshot.version}`, `Closed ${dateText(closedOn)} ${closedBy}`].join(' · '), note);
  if (snapshot.trigger === 'BASELINE') doc.paragraph(`Reconstructed at go-live from the log as it was on ${dateText(closedOn)}.`, note);
  if (snapshot.reason !== null) doc.paragraph(`Reason: ${snapshot.reason}`, note);
}

/** The tiles of the dashboard: percent first, the count under it (docs/05 section 10.9). */
export function drawTiles(doc: PdfDocument, { kpis: { tiles, bases, rejection } }: MonthEndSnapshot): void {
  const rated = (label: string, { count, rate }: CountWithRate, base: number) => [label, percentText(rate), `${countText(count)} of ${countText(base)}`] as const;
  const figures = [
    ['Total submittals', countText(tiles.total), 'latest revisions'] as const,
    rated('Approved (A + B)', tiles.approved, bases.total),
    rated('Under review', tiles.underReview, bases.total),
    rated('Revise / rejected (C + D)', tiles.reviseOrRejected, bases.total),
    rated('Overdue with the consultant', tiles.overdue, bases.withConsultant),
    rated('Late vs plan', tiles.lateVsPlan, bases.notSubmitted),
  ];
  doc.space(12);
  doc.ensure(2 * TILE.height + TILE.gap + 26);
  const width = (CONTENT - (TILE.columns - 1) * TILE.gap) / TILE.columns;
  const top = doc.y;
  figures.forEach(([label, value, detail], i) => {
    const x = PAGE.margin + (i % TILE.columns) * (width + TILE.gap);
    const y = top + Math.floor(i / TILE.columns) * (TILE.height + TILE.gap);
    doc.canvas.rounded({ x, y, width, height: TILE.height }, 'tint', 6);
    doc.canvas.text(label, x + 10, y + 16, { size: 8.5, color: 'muted' });
    doc.canvas.text(value, x + 10, y + 36, { size: 17, weight: 'semibold' });
    doc.canvas.text(detail, x + 10, y + 49, { size: 8.5, color: 'muted' });
  });
  doc.y = top + 2 * TILE.height + TILE.gap + 6;
  const result = rejection.met === null ? 'not known' : rejection.met ? 'met' : 'not met';
  doc.paragraph(`Rejection target: below ${percentText(rejection.target)}, ${result}.`, { size: 9 });
}

export function drawChange(doc: PdfDocument, month: string, change: MonthChange): void {
  doc.heading(`Change since ${monthText(change.previousMonth)}`, 150, 'This month against the closed month before it.');
  drawTable(
    doc,
    [
      { header: 'Figure', share: 0.4 },
      { header: monthText(change.previousMonth), share: 0.2, numeric: true },
      { header: monthText(month), share: 0.2, numeric: true },
      { header: 'Change', share: 0.2, numeric: true },
    ],
    change.figures.map((f) => [MONTH_FIGURE_LABELS[f.id], figureText(f, 'before'), figureText(f, 'now'), changeText(f)]),
  );
}

export function drawSubcontractors(doc: PdfDocument, all: readonly SubcontractorKpis[]): void {
  if (all.length === 0) return;
  const rows = [...all].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)).slice(0, SUBCONTRACTORS);
  const hint = rows.length < all.length ? `The ${rows.length} with the most submittals, of ${all.length}. The Excel export lists them all.` : undefined;
  doc.heading('Subcontractors', 80, hint);
  drawTable(
    doc,
    [
      { header: 'Subcontractor', share: 0.32 },
      { header: 'Total', share: 0.1, numeric: true },
      { header: 'Approval rate', share: 0.16, numeric: true },
      { header: 'Under review', share: 0.15, numeric: true },
      { header: 'Revise / rej.', share: 0.15, numeric: true },
      { header: 'Overdue', share: 0.12, numeric: true },
    ],
    rows.map((s) => [s.name, countText(s.total), percentText(s.approvalRate), countText(s.underReview), countText(s.reviseOrRejected), countText(s.overdue)]),
  );
}

function drawIssue(doc: PdfDocument, issue: MonthReportIssue): void {
  const state = issue.closedOn === null ? 'open' : `closed ${dateText(issue.closedOn)}`;
  const facts = [issue.type === 'IMPACT' ? 'Impact' : 'Area of concern', issue.category, `raised ${dateText(issue.raisedOn)}`, state];
  doc.ensure(32);
  doc.paragraph(issue.title, { size: 10, weight: 'semibold' });
  doc.paragraph(facts.filter((fact) => fact !== null).join(' · '), { size: 8.5, color: 'muted' });
  if (issue.resolution !== null) doc.paragraph(`How it was solved: ${issue.resolution}`, { size: 9.5 });
  if (issue.actionsTaken !== null) doc.paragraph(`Actions taken: ${issue.actionsTaken}`, { size: 9.5 });
  doc.space(8);
}

/** The written part of a closed month, as frozen. */
export function drawWritten(doc: PdfDocument, { version, text, issues }: StoredReportVersion): void {
  doc.heading('Written report', 60, `Version ${version}`);
  for (const [title, key] of REPORT_PARTS) {
    doc.ensure(34);
    doc.paragraph(title, { size: 10, weight: 'semibold' });
    const written = text[key].trim();
    doc.paragraph(written === '' ? 'Nothing written.' : written, { size: 9.5, color: written === '' ? 'muted' : 'slate' });
    doc.space(8);
  }
  doc.heading('Issues raised or closed in the month', 40);
  if (issues.length === 0) doc.paragraph('None.', { size: 9.5, color: 'muted' });
  for (const issue of issues) drawIssue(doc, issue);
}
