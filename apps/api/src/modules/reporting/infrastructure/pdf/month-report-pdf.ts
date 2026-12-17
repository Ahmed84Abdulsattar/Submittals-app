import { Injectable } from '@nestjs/common';
import { LOG_NAMES, monthText, percentText } from '../../application/export/format';
import { MonthReportPdf, type MonthReportDocument } from '../../application/month-report-pdf';
import { drawBreakdown, drawProgress, drawStatuses, PROGRESS_HEIGHT } from './charts';
import { PdfDocument } from './document';
import { drawChange, drawHead, drawSubcontractors, drawTiles, drawWritten } from './sections';

function drawLog(doc: PdfDocument, report: MonthReportDocument): void {
  const { snapshot, change } = report;
  const { kpis, monthlyProgress, month } = snapshot;
  drawHead(doc, report);
  drawTiles(doc, snapshot);
  doc.heading('Where the submittals stand', 110, 'Share of all latest revisions by status.');
  drawStatuses(doc, kpis.statusDistribution);
  const disciplines = kpis.byDiscipline.filter((bar) => bar.total > 0);
  if (disciplines.length > 0) {
    doc.heading('By discipline', 80, 'Share of the submittals of each discipline, with their number at the end.');
    drawBreakdown(doc, disciplines);
  }
  if (change !== null) drawChange(doc, month, change);
  const soFar = percentText(monthlyProgress.months.at(-1)?.cumulativeApprovalRate ?? null);
  doc.heading('Monthly progress', PROGRESS_HEIGHT, `Every revision of the last 12 months. Cumulative approval: ${soFar}.`);
  drawProgress(doc, monthlyProgress);
  drawSubcontractors(doc, snapshot.subcontractors);
}

/** The month-end report as a branded A4 PDF (ADR-0025): Innovo's font, logo and colours, charts drawn as vectors. */
@Injectable()
export class BrandedMonthReportPdf extends MonthReportPdf {
  render(logs: readonly [MonthReportDocument, ...MonthReportDocument[]]): Uint8Array {
    const [{ project, snapshot, written }] = logs;
    const names = logs.map((log) => LOG_NAMES[log.snapshot.logType]).join(', ');
    const title = `${project.code} · ${monthText(snapshot.month)} · ${names}`;
    const doc = new PdfDocument({ title: `Month-end report · ${title}`, footer: `Innovo Submittals · ${title}` });
    logs.forEach((log, i) => {
      if (i > 0) doc.startPart();
      drawLog(doc, log);
    });
    if (written !== null) drawWritten(doc, written);
    return doc.bytes();
  }
}
