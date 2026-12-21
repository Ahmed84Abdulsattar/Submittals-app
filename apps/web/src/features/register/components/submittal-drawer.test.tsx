import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentSearch } from '../test/navigation-mock';
import type { Project, SubmittalHistory } from '@innovo/contracts';
import { clickTwice } from '@/shared/api/test-click-twice';
import { projectMethods } from '@/shared/project/test-utils';
import { TECHNICAL_MANAGER, msRow, project, renderRegister, row, pageOf, sessionMethods } from '../test/harness';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

afterEach(cleanup);

/** Opens the row with this reference from the keyboard (Enter), as a keyboard user would. */
async function openRow(ref: string): Promise<HTMLElement> {
  const cell = await screen.findByText(ref);
  const tr = cell.closest('tr');
  if (!tr) throw new Error('row not found');
  fireEvent.keyDown(tr, { key: 'Enter' });
  return screen.findByRole('dialog', { name: ref });
}

const openFirstRow = () => openRow('SD-ARC-001');

describe('submittal drawer', () => {
  it('opens on Enter with the read-only fields, keeps the row in the URL and closes with Escape', async () => {
    renderRegister();
    const dialog = await openFirstRow();
    expect(within(dialog).getByText('Overdue days')).toBeTruthy();
    expect(within(dialog).getByText('Rev 0 · Latest')).toBeTruthy();
    expect(within(dialog).getByRole('tab', { name: 'Revisions' })).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: /^Correct/ })).toBeNull();
    expect(currentSearch().get('open')).toBe('s1');

    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(currentSearch().get('open')).toBeNull();
  });

  it('shows an error panel when the submittal cannot be loaded', async () => {
    const getSubmittal = vi.fn().mockRejectedValue(new Error('down'));
    renderRegister({ getSubmittal }, 'open=gone');
    expect(await screen.findByText('Could not load the submittal', {}, { timeout: 4000 })).toBeTruthy();
  });

  it('shows the Material fields of a material row', async () => {
    renderRegister({
      listSubmittals: () => Promise.resolve(pageOf([msRow()])),
      getSubmittal: () => Promise.resolve(msRow()),
    });
    const dialog = await openRow('MS-001');
    expect(within(dialog).getByText('Material item')).toBeTruthy();
    expect(within(dialog).getByText('Fire door')).toBeTruthy();
    expect(within(dialog).queryByText('Location 1')).toBeNull();
  });
});

describe('markers', () => {
  it('flags legacy, retired, corrected rows and calculated Overdue Days', async () => {
    const legacy = row({
      source: 'LEGACY',
      retired: true,
      overdueSource: 'CALCULATED',
      revisionState: 'S',
      correctedInApp: true,
      corrections: [{ id: 'c1', field: 'title', excelValue: 'Old', correctedValue: 'Door schedule', status: 'ACTIVE' }],
    });
    renderRegister({ getSubmittal: () => Promise.resolve(legacy) });
    const dialog = await openFirstRow();
    // The list row shows at once; the full record (here a different one) replaces it when it arrives.
    expect(await within(dialog).findByText('Legacy')).toBeTruthy();
    expect(within(dialog).getByText('Retired')).toBeTruthy();
    expect(within(dialog).getByText('Rev 0 · Superseded')).toBeTruthy();
    expect(within(dialog).getByText('Corrected in app')).toBeTruthy();
    expect(within(dialog).getByText('Calculated')).toBeTruthy();
    expect(within(dialog).getByText('Excel: Old')).toBeTruthy();
  });

  it('lists the drawings of a combined legacy submittal', async () => {
    const combined = row({
      source: 'LEGACY',
      drawings: [
        { drawingNo: 'A-101', title: 'Ground floor plan', status: 'B' },
        { drawingNo: 'A-102', title: 'First floor plan', status: 'C' },
      ],
    });
    renderRegister({ getSubmittal: () => Promise.resolve(combined) });
    const dialog = await openFirstRow();
    const table = await within(dialog).findByRole('table', { name: 'Drawings combined into this legacy submittal' });
    expect(within(table).getByText('A-102')).toBeTruthy();
    expect(within(table).getByText('Ground floor plan')).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: /^Show all/ })).toBeNull();
  });

  it('lists ten drawings, then all of them', async () => {
    const drawings = Array.from({ length: 14 }, (_, i) => ({ drawingNo: `A-${200 + i}`, title: 'Plan', status: 'B' }));
    renderRegister({ getSubmittal: () => Promise.resolve(row({ source: 'LEGACY', drawings })) });
    const dialog = await openFirstRow();
    const table = await within(dialog).findByRole('table', { name: 'Drawings combined into this legacy submittal' });
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show all 14' }));
    expect(within(table).getByText('A-213')).toBeTruthy();
  });
});

describe('revisions', () => {
  it('lists every revision with its state and opens the one that is clicked', async () => {
    const older = row({ id: 's0', rev: 0, status: 'C', revisionState: 'S', source: 'LEGACY' });
    renderRegister({ listRevisions: () => Promise.resolve({ items: [older, row({ rev: 1 })] }) });
    const dialog = await openFirstRow();

    fireEvent.click(within(dialog).getByRole('tab', { name: 'Revisions' }));
    expect(await within(dialog).findByText('S Superseded')).toBeTruthy();
    expect(within(dialog).getByText('Legacy')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: /Revision 0/ }));

    await waitFor(() => expect(currentSearch().get('open')).toBe('s0'));
  });
});

describe('history', () => {
  const openHistory = async (history: SubmittalHistory) => {
    renderRegister({ getSubmittalHistory: () => Promise.resolve(history) });
    const dialog = await openFirstRow();
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Timeline' }));
    return dialog;
  };

  it('shows who had the submittal, who has it now, and what a later file changed', async () => {
    const dialog = await openHistory({
      stages: [
        { rev: 0, holder: 'CONSULTANT', from: '2026-10-01', to: '2026-10-15', days: 14 },
        { rev: 0, holder: 'CONTRACTOR', from: '2026-10-15', to: null, days: 1 },
      ],
      changes: [
        { id: 'c1', rev: 0, field: 'dateReturned', oldValue: null, newValue: '2026-10-15', changedAt: '2026-10-16T06:30:00.000Z', fileName: 'i128 SD.xlsx' },
      ],
    });
    const stages = await within(dialog).findByRole('list', { name: 'Who had it, and for how long' });
    const [first, now] = within(stages).getAllByRole('listitem');
    for (const part of ['Consultant', '1 Oct 2026 to 15 Oct 2026', '14 days']) expect(first?.textContent).toContain(part);
    for (const part of ['Innovo', 'Has it now', '1 day']) expect(now?.textContent).toContain(part);
    const change = within(within(dialog).getByRole('list', { name: 'Changes in the Excel file' })).getByRole('listitem');
    for (const part of ['Date returned', 'From: -', 'To: 15 Oct 2026', 'i128 SD.xlsx']) expect(change.textContent).toContain(part);
  });

  it('says so when there are no dates and no recorded changes', async () => {
    const dialog = await openHistory({ stages: [], changes: [] });
    expect(await within(dialog).findByText('No dates in the log yet.')).toBeTruthy();
    expect(within(dialog).getByText(/^No changes recorded yet\./)).toBeTruthy();
  });
});

describe('overdue days from the file', () => {
  it('puts the last-saved time of the file on its own caption line under the Overdue days label', async () => {
    const sdFile = {
      id: 'f1', projectId: 'p1', logType: 'SD', source: 'UNIFIED', origin: 'UPLOAD', sharepointItemId: null, eTag: null,
      path: 'sd.xlsx', fileName: 'sd.xlsx', lastModified: '2026-10-19T09:00:00.000Z', templateVersion: null,
      profileId: null, status: 'ACTIVE', lastSyncRunId: null,
    } as const;
    const saved: Project = { ...project, sourceFiles: { ...project.sourceFiles, SD: sdFile } };
    renderRegister(projectMethods([saved]));
    const dialog = await openFirstRow();

    // The zone is said once for the panel (audit A15), not after every time.
    const caption = within(dialog).getByText('File last saved 19 Oct 2026 · 09:00');
    expect(within(dialog).getAllByText('Times in UTC')).toHaveLength(1);
    expect(caption.tagName).toBe('DD');
    expect(caption.parentElement?.querySelector('dt')?.textContent).toBe('Overdue days');
    expect(within(dialog).getByText('5').closest('dd')).not.toBe(caption);
  });
});

describe('comments and attachments', () => {
  it('lists app-only comments and hides the form without comments:write', async () => {
    const comment = { id: 'c1', submittalId: 's1', author: { id: 'u2', name: 'Sara' }, body: 'Chased the consultant', createdAt: '2026-09-03T09:30:00.000Z' };
    renderRegister({ listComments: () => Promise.resolve({ items: [comment], page: 1, pageSize: 50, total: 1, totalPages: 1 }) });
    const dialog = await openFirstRow();

    fireEvent.click(within(dialog).getByRole('tab', { name: 'Comments' }));

    expect(await within(dialog).findByText('Chased the consultant')).toBeTruthy();
    expect(within(dialog).queryByLabelText('Add a comment')).toBeNull();
  });

  it('shows the empty state of the attachments', async () => {
    renderRegister();
    const dialog = await openFirstRow();
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Attachments' }));
    expect(await within(dialog).findByText('No attachments yet.')).toBeTruthy();
  });
});

describe('review track', () => {
  const answered = { consultantCode: 'A', status: 'A', statusDescription: 'Approved' } as const;
  it.each([
    ['not submitted', { dateSubmitted: null, daysUnderReview: null, status: 'NS' }, /^Not submitted yet · 14 review days once submitted$/],
    ['answered without a date submitted', { ...answered, dateSubmitted: null, dateReturned: '2026-09-10', daysUnderReview: null }, /^The date submitted is missing/],
    ['answered without a date returned', { ...answered, daysUnderReview: 49 }, /^The date returned is missing/],
    ['returned before it was submitted', { ...answered, dateReturned: '2026-08-10', daysUnderReview: null }, /^The date returned is before the date submitted/],
    ['submitted later than today', { dateSubmitted: '2027-01-10', daysUnderReview: null }, /^The date submitted is still to come/],
  ] as const)('says what is known: %s', async (_case, dates, sentence) => {
    const shown = row(dates);
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([shown])), getSubmittal: () => Promise.resolve(shown) });
    const track = within(await openFirstRow()).getByRole('region', { name: 'Review track' });
    expect(within(track).getByText(sentence)).toBeTruthy();
    expect(within(track).queryByText(/so far|in review/)).toBeNull();
  });
});

describe('a double click', () => {
  it('stores one comment for a double click', async () => {
    const addComment = vi.fn(() => new Promise<never>(() => undefined));
    renderRegister({ ...sessionMethods(TECHNICAL_MANAGER), addComment });
    const dialog = await openFirstRow();
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Comments' }));
    fireEvent.change(await within(dialog).findByLabelText('Comment'), { target: { value: ' Call the consultant ' } });
    clickTwice(within(dialog).getByRole('button', { name: 'Add comment' }));
    await waitFor(() => expect(addComment).toHaveBeenCalledWith('p1', 's1', { body: 'Call the consultant' }));
    expect(addComment).toHaveBeenCalledTimes(1);
  });

  it('stores one attachment when the same file arrives twice', async () => {
    const uploadAttachment = vi.fn(() => new Promise<never>(() => undefined));
    renderRegister({ ...sessionMethods([...TECHNICAL_MANAGER, 'attachments:write']), uploadAttachment });
    const dialog = await openFirstRow();
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Attachments' }));
    const input = await within(dialog).findByLabelText('Attach a file', { selector: 'input' });
    const files = [new File(['x'], 'letter.pdf', { type: 'application/pdf' })];
    fireEvent.change(input, { target: { files } });
    fireEvent.change(input, { target: { files } });
    await waitFor(() => expect(uploadAttachment).toHaveBeenCalled());
    expect(uploadAttachment).toHaveBeenCalledTimes(1);
  });
});
