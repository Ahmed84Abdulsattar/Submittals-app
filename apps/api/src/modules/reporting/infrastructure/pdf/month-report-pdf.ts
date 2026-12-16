import { Injectable } from '@nestjs/common';
import { LOG_NAMES, monthText, percentText } from '../../application/export/format';
import { MonthReportPdf, type MonthReportDocument } from '../../application/month-report-pdf';
import { drawBreakdown, drawProgress, drawStatuses, PROGRESS_HEIGHT } from './charts';
import { PdfDocument } from './document';
import { drawChange, drawHead, drawSubcontractors, drawTiles, drawWritten } from './sections';

/** The month-end report as a branded A4 PDF (ADR-0025): Innovo's font, logo and colours, charts drawn as vectors. */
@Injectable()
export class BrandedMonthReportPdf extends MonthReportPdf {
  render(report: MonthReportDocument): Uint8Array {
    const { project, snapshot, change, written } = report;
    const { kpis, monthlyProgress, month, logType } = snapshot;
    const title = `${project.code} · ${monthText(month)} · ${LOG_NAMES[logType]}`;
    const doc = new PdfDocument({ title: `Month-end report · ${title}`, footer: `Innovo Submittals · ${title}` });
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
    if (written !== null) drawWritten(doc, written);
    return doc.bytes();
  }
}
