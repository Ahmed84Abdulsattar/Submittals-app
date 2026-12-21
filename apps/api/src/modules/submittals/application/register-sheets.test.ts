import type { Submittal } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { revisionCounter, revisionKeyOf } from '../domain/revision-count';
import { viewRows } from '../domain/row-views';
import { storedRow, testSettings, TODAY } from '../domain/rows.fixture';
import { appendSheets, type SheetRows } from './export-register';
import { presentSubmittal } from './present-submittal';
import { dayCell, registerSheets } from './register-sheets';

const SETTINGS = testSettings();

function presented(): Submittal[] {
  const rows = [
    storedRow({ logType: 'SD', submittalRef: 'SD-1', dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', consultantCode: 'C', remarks: 'Resubmit' }),
    storedRow({ logType: 'SD', submittalRef: 'SD-2', plannedSubmissionDate: '2026-12-01' }),
    storedRow({ logType: 'MS', submittalRef: 'MS-1', dateSubmitted: '2026-10-01', dateReceivedFromSubcon: '2026-09-28' }),
  ];
  const counter = revisionCounter(rows.map(revisionKeyOf));
  const shown = viewRows(rows, [], SETTINGS, TODAY).map((v) => presentSubmittal(v, SETTINGS, counter));
  return shown.map((s, i) => (i === 1 ? { ...s, correctedInApp: true } : s));
}

const columnOf = (sheet: { header: readonly string[] }, title: string): number => sheet.header.indexOf(title);

describe('register export sheets', () => {
  it('say how each column is shown: dates, whole numbers, codes, statuses, long text and the corrected flag', () => {
    const [sd] = registerSheets(presented());
    const kindOf = (title: string) => sd?.columns?.[columnOf(must(sd), title)]?.kind;
    expect(sd?.columns).toHaveLength(sd?.header.length ?? -1);
    expect(['Submittal Ref. No.', 'Rev.'].map(kindOf)).toEqual(['text', 'text']);
    expect(['Planned Submission Date', 'Date Submitted', 'Due Date', 'Date Returned'].map(kindOf)).toEqual(['date', 'date', 'date', 'date']);
    expect(['Submission Delay (days)', 'Days Under Review', 'Overdue Days', 'No. of Sheets'].map(kindOf)).toEqual(['int', 'int', 'int', 'int']);
    expect(['Consultant Code', 'Status', 'Remarks', 'Corrected in app'].map(kindOf)).toEqual(['code', 'status', 'longText', 'flag']);
    expect(sd?.frozenColumns).toBe(2);
  });

  it('write the dates as real dates of the same calendar day and keep every other value as the app shows it', () => {
    const rows = presented();
    const [sd, ms] = registerSheets(rows);
    const first = must(sd?.rows[0]);
    const sheet = must(sd);
    expect(first[columnOf(sheet, 'Date Submitted')]).toEqual(new Date('2026-09-01T00:00:00.000Z'));
    expect(first[columnOf(sheet, 'Planned Submission Date')]).toBeNull();
    expect(first[columnOf(sheet, 'Consultant Code')]).toBe('C');
    expect(first[columnOf(sheet, 'Status')]).toBe(rows[0]?.status);
    expect(first[columnOf(sheet, 'Overdue Days')]).toBe(rows[0]?.overdueDays);
    expect(first.slice(0, 2)).toEqual(['SD-1', 0]);
    expect(must(ms?.rows[0])[columnOf(must(ms), 'Date Received from Subcon')]).toEqual(dayCell('2026-09-28'));
  });

  it('flag the rows corrected in the app, in the order of the rows', () => {
    const [sd, ms] = registerSheets(presented());
    expect(sd?.correctedRows).toEqual([false, true]);
    expect(must(sd?.rows[1])[columnOf(must(sd), 'Corrected in app')]).toBe('Yes');
    expect(ms?.correctedRows).toEqual([false]);
  });

  it('keep the flags with their rows when an export is written a chunk at a time', () => {
    const rows = presented().filter((s) => s.logType === 'SD');
    const into = new Map<string, SheetRows>();
    appendSheets(into, registerSheets(rows.slice(0, 1)));
    appendSheets(into, registerSheets(rows.slice(1)));
    appendSheets(into, registerSheets([]));
    expect([...into.values()]).toEqual(registerSheets(rows));
  });

  it('give the empty Register sheet when nothing matches', () => {
    expect(registerSheets([]).map((s) => [s.name, s.rows.length, s.correctedRows])).toEqual([['Register', 0, []]]);
  });
});

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('missing');
  return value;
}
