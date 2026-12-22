import { LOG_TYPES, type LogType, type SubcontractorLogsQuery } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import type { ExportAudit } from '../../submittals';
import { ExportMonthReport } from './export-month-report';
import type { MonthDocuments } from './month-documents';
import type { MonthReportPdf } from './month-report-pdf';
import type { ProjectDirectory } from './ports';
import { GetSubcontractorLogs, type SubcontractorScope } from './subcontractors';

/** Each read waits until the test releases it: the reads started before the first one answered are the parallel ones. */
function heldReads<T>(answer: T) {
  const asked: LogType[] = [];
  const releases: (() => void)[] = [];
  const read = (logType: LogType): Promise<T> => {
    asked.push(logType);
    return new Promise<T>((resolve) => releases.push(() => resolve(answer)));
  };
  const releaseAll = () => releases.splice(0).forEach((release) => release());
  return { asked, read, releaseAll };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('independent reads of the three logs', () => {
  it('the subcontractor logs page asks for every log before the first answers', async () => {
    const held = heldReads({ inputs: [], projects: [] });
    const scope = { load: (request: { query: { logType: LogType } }) => held.read(request.query.logType) } as unknown as SubcontractorScope;
    const done = new GetSubcontractorLogs(scope).execute('gamma', { visibleProjectIds: [], query: {} as SubcontractorLogsQuery }).catch(() => null);
    await settle();
    expect(held.asked).toEqual([...LOG_TYPES]);
    held.releaseAll();
    await done;
  });

  it('the month report reads every log before the first answers', async () => {
    const held = heldReads(null);
    const projects = { find: () => Promise.resolve({ id: 'p1', code: 'P1' }) } as unknown as ProjectDirectory;
    const documents = { find: (_p: unknown, _m: string, logType: LogType) => held.read(logType) } as unknown as MonthDocuments;
    const done = new ExportMonthReport(projects, documents, {} as MonthReportPdf, {} as ExportAudit).execute('p1', '2026-09').catch((e: unknown) => e);
    await settle();
    expect(held.asked).toEqual([...LOG_TYPES]);
    held.releaseAll();
    expect(await done).toMatchObject({ code: 'MONTH_NOT_CLOSED' });
  });
});
