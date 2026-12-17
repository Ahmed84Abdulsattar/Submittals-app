import type { MonthEndSnapshot } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import type { MonthReportDocument } from '../../application/month-report-pdf';
import { createWorld, msSampleRows, must, projectOf } from '../../application/reporting.fixture';
import { BrandedMonthReportPdf } from './month-report-pdf';
import { PdfDocument } from './document';
import { readPdf } from './pdf-reader.fixture';

const MONTH = '2026-09';

/** A closed month of the template's material sample, as the export hands it over. */
async function closedMonth(): Promise<MonthReportDocument> {
  const world = createWorld('2026-10-03');
  world.add(projectOf('i128', { name: 'Wasl Tower' }), msSampleRows());
  await world.close.execute({ projectId: 'i128', month: MONTH, closedById: 'user-admin' });
  await world.exporter.execute({ projectId: 'i128', month: MONTH, format: 'pdf', logType: 'MS' });
  return must(world.printed[0]);
}
const draw = (report: MonthReportDocument) => readPdf(new BrandedMonthReportPdf().render([report]));

describe('the printed month-end report', () => {
  it('shows the closed figures percent first, the charts, the subcontractors and page numbers', async () => {
    const report = await closedMonth();
    const { kpis } = report.snapshot;
    const { pages, objects } = draw(report);
    const text = pages.flat();
    for (const words of ['Month-end report', 'September 2026 · Materials', 'I128 · Wasl Tower', 'Where the submittals stand', 'By discipline', 'Monthly progress', 'Subcontractors', `Page 1 of ${pages.length}`])
      expect(text).toContain(words);
    expect(text).toContain(`${(must(kpis.tiles.approved.rate) * 100).toFixed(1)}%`);
    expect(text).toContain(`${kpis.tiles.approved.count} of ${kpis.tiles.total}`);
    expect(text).not.toContain('�');
    expect([...objects.values()].filter((o) => o.includes('/FontFile2'))).not.toHaveLength(0);
    expect([...objects.values()][0]).toContain('/Lang (en-GB)');
  });

  it('adds the change since the closed month before and the written part when they are there', async () => {
    const report = await closedMonth();
    expect(draw({ ...report, written: null }).pages.flat()).not.toContain('Written report');
    const written = {
      version: 2, trigger: 'RECLOSE', reason: null, checklist: [], frozenAt: '2026-10-02T08:00:00.000Z', frozenById: null,
      text: { technicalIssues: 'Façade brackets late.\nSolved with Rev 2.', actionsTaken: '', impactNotes: 'Şişli site' },
      issues: [{ id: 'i1', type: 'IMPACT', title: 'Late podium approval', category: 'Late approval', raisedOn: '2026-09-10', closedOn: null, resolution: 'Approved as Rev C.', actionsTaken: null }],
    } as const;
    const change = { previousMonth: '2026-08', figures: [{ id: 'TOTAL', before: 10, now: 12, change: 2 }] } as const;
    const text = draw({ ...report, written, change: { ...change, figures: [...change.figures] } }).pages.flat();
    for (const words of ['Change since August 2026', '+2', 'Façade brackets late.', 'Solved with Rev 2.', 'Nothing written.', 'Late podium approval', 'Impact · Late approval · raised 10 Sep 2026 · open', 'How it was solved: Approved as Rev C.'])
      expect(text).toContain(words);
    // Turkish letters come from the second file of the same font.
    expect(text.join('')).toContain('Şişli site');
  });

  it('draws a month without any submittal', async () => {
    const report = await closedMonth();
    const { kpis } = report.snapshot;
    const none = { count: 0, rate: null };
    const snapshot: MonthEndSnapshot = {
      ...report.snapshot,
      closedBy: null,
      subcontractors: [],
      kpis: { ...kpis, bases: { total: 0, withConsultant: 0, notSubmitted: 0 }, tiles: { total: 0, approved: none, underReview: none, reviseOrRejected: none, overdue: none, lateVsPlan: none }, byDiscipline: [], statusDistribution: kpis.statusDistribution.map((s) => ({ ...s, ...none })) },
      monthlyProgress: { ...report.snapshot.monthlyProgress, months: report.snapshot.monthlyProgress.months.map((m) => ({ ...m, submitted: 0, approved: 0, cumulativeApprovalRate: null })) },
    };
    const text = draw({ ...report, snapshot }).pages.flat();
    expect(text).toContain('0 of 0');
    expect(text).not.toContain('NaN');
    expect(text.some((t) => t.endsWith('automatically'))).toBe(true);
  });
});

describe('every log of a project in one file', () => {
  it('starts each log on a page with its own head and writes the report of the month once, at the end', async () => {
    const report = await closedMonth();
    const written = {
      version: 1, trigger: 'CLOSE', reason: null, checklist: [], frozenAt: '2026-10-02T08:00:00.000Z', frozenById: null,
      text: { technicalIssues: 'Brackets late.', actionsTaken: '', impactNotes: '' }, issues: [],
    } as const;
    const other: MonthReportDocument = { ...report, snapshot: { ...report.snapshot, logType: 'SD' }, written };
    const { pages } = readPdf(new BrandedMonthReportPdf().render([{ ...report, written }, other]));
    const heads = pages.map((page, i) => (page.includes('Month-end report') ? i : -1)).filter((i) => i >= 0);
    expect(heads).toHaveLength(2);
    expect(heads[0]).toBe(0);
    expect(pages[heads[1] ?? 0]).toContain('September 2026 · Shop Drawings');
    // The band of the second head is not written over by the running title.
    expect(pages[heads[1] ?? 0]?.some((t) => t.startsWith('Month-end report · '))).toBe(false);
    expect(pages.flat().filter((t) => t === 'Written report')).toHaveLength(1);
    expect(pages.findIndex((page) => page.includes('Written report'))).toBeGreaterThanOrEqual(heads[1] ?? 0);
    expect(pages.flat()).toContain('Innovo Submittals · I128 · September 2026 · Materials, Shop Drawings');
  });
});

describe('a long reason', () => {
  it('moves the figures to the next page instead of drawing them over the footer', async () => {
    const report = await closedMonth();
    const reason = Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n');
    const { pages } = draw({ ...report, snapshot: { ...report.snapshot, reason } });
    expect(pages[0]).toContain('line 39');
    expect(pages[0]).not.toContain('Total submittals');
    expect(pages[1]).toContain('Total submittals');
  });
});

describe('long text', () => {
  const doc = () => new PdfDocument({ title: 't', footer: 'f' });

  it('goes on over as many pages as it needs, without losing a word', () => {
    const words = Array.from({ length: 4000 }, (_, i) => `word${i}`);
    const long = doc();
    long.paragraph(words.join(' '), { size: 10 });
    const { pages } = readPdf(long.bytes());
    expect(pages.length).toBeGreaterThan(2);
    expect(pages.flat().filter((line) => line.startsWith('word')).join(' ')).toBe(words.join(' '));
  });

  it('splits a word wider than the page, keeps typed line breaks and writes unknown letters as "?"', () => {
    const { type } = doc();
    const lines = type.wrap('W'.repeat(200), 500, 10);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe('W'.repeat(200));
    expect(lines.every((line) => type.width(line, 10) <= 500)).toBe(true);
    expect(type.wrap('a\n\nb', 500, 10)).toEqual(['a', '', 'b']);
    expect(type.width('漢', 10)).toBe(type.width('?', 10));
    expect(type.fit('A very long subcontractor name', 60, 9)).toMatch(/^A very.*…$/);
  });
});
