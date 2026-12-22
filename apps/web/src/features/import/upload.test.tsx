import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnalysisRefused } from '@innovo/contracts';
import { clickTwice } from '@/shared/api/test-click-twice';
import { project } from '@/shared/project/test-utils';
import { problem } from '@/shared/session/test-utils';
import { ADMIN, ENGINEER, VIEWER, chooseFile, openUpload, ready, renderImport, run, spy } from './test-utils';
import { chooseOption, optionsOf } from '@/shared/test/choose-option';

const replace = vi.fn();
const push = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/import', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace, push }) }));

afterEach(() => {
  cleanup();
  replace.mockReset();
  push.mockReset();
});

describe('One-step upload', () => {
  it('has no Upload Excel button for users who cannot upload', async () => {
    renderImport(VIEWER);
    await screen.findByRole('heading', { name: 'Import and sync' });
    expect(screen.queryByRole('button', { name: 'Upload Excel' })).toBeNull();
  });

  it('opens a drop zone with a real button and no other field', async () => {
    renderImport(ENGINEER);
    const dialog = await openUpload();
    expect(within(dialog).getByText('Drop an Excel log here')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Choose a file' })).toBeTruthy();
    expect(within(dialog).queryByRole('combobox')).toBeNull();
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
    expect(within(dialog).queryByText('What are you uploading?')).toBeNull();
  });

  it('explains a file that is not .xlsx and sends nothing', async () => {
    const analyseUpload = spy(ready());
    renderImport(ENGINEER, { analyseUpload });
    await openUpload();
    chooseFile(new File(['x'], 'notes.csv'));
    expect(await screen.findByText(/not an .xlsx file/)).toBeTruthy();
    expect(analyseUpload).not.toHaveBeenCalled();
  });

  it('reads the file at once and shows the detected format, log type, project and counts', async () => {
    const analyseUpload = spy(ready({ counts: { rows: 379, new: 300, changed: 40, removed: 2, unchanged: 37, skipped: 0, toReview: 0, warnings: 2, mepExcluded: 14 } }));
    renderImport(ENGINEER, { analyseUpload });
    const dialog = await openUpload();
    chooseFile();
    await waitFor(() => expect(analyseUpload).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Unified template')).toBeTruthy();
    expect(within(dialog).getByText('Shop Drawings')).toBeTruthy();
    const strip = screen.getByLabelText('Detected in the file');
    expect(within(strip).getByText('i128 Tower')).toBeTruthy();
    expect(within(strip).getByText('Existing project')).toBeTruthy();
    const numbers = screen.getByRole('region', { name: 'What will be imported' });
    const figure = (label: string) => within(numbers).getByText(label).parentElement?.textContent?.replace(label, '');
    expect(figure('To add')).toBe('300');
    expect(figure('To change')).toBe('40');
    expect(figure('To remove')).toBe('2');
    expect(within(numbers).getByText('37 unchanged · 14 MEP rows excluded · 2 row warnings')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Import 379 submittals' })).toBeTruthy();
    expect(screen.getByText('log.xlsx')).toBeTruthy();
    expect(screen.getByTestId('file-card').textContent).toContain('393 rows read');
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('removes the chosen file and returns to the drop zone', async () => {
    renderImport(ENGINEER, { analyseUpload: spy(ready()) });
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove log.xlsx' }));
    expect(await screen.findByText('Drop an Excel log here')).toBeTruthy();
  });

  it('imports with one primary button labelled with the count, then offers the register and dashboard', async () => {
    const commitImport = spy(run({ projectId: 'p1' }));
    renderImport(ENGINEER, { analyseUpload: spy(ready()), commitImport });
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Import 379 submittals' }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
    expect(commitImport.mock.calls[0]).toEqual(['up1', { logType: 'SD', projectCode: 'i128' }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Open register' }));
    expect(push).toHaveBeenCalledWith('/submittals?project=p1');
    expect(screen.getByRole('button', { name: 'Open dashboard' })).toBeTruthy();
  });

  it('sends one import for a double click, so a new project is not created twice', async () => {
    const commitImport = spy(run({ projectId: 'p1' }));
    renderImport(ENGINEER, { analyseUpload: spy(ready()), commitImport });
    await openUpload();
    chooseFile();
    clickTwice(await screen.findByRole('button', { name: 'Import 379 submittals' }));
    expect(await screen.findByText('Import finished')).toBeTruthy();
    expect(commitImport).toHaveBeenCalledTimes(1);
  });

  it('selects the project of the finished import', async () => {
    renderImport(ENGINEER, { analyseUpload: spy(ready()), commitImport: spy(run({ projectId: 'p9' })) });
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Import 379 submittals' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/import?project=p9', { scroll: false }));
  });

  it('shows a new project as text and creates it from the file', async () => {
    const commitImport = spy(run({ projectId: 'p9', createdProject: true }));
    const analysis = ready({ project: { code: 'i121', name: 'Harbour', exists: false, projectId: null } });
    renderImport(ADMIN, { analyseUpload: spy(analysis), commitImport });
    await openUpload();
    chooseFile();
    expect(await screen.findByText('i121 Harbour')).toBeTruthy();
    expect(screen.getByText('New project i121 · created when you import')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Import 379 submittals' }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
    expect(commitImport.mock.calls[0]?.[1]).toEqual({ logType: 'SD', projectCode: 'i121', projectName: 'Harbour' });
  });

  it('lets the admin choose who can see a project the import created', async () => {
    const setProjectMembers = spy(project);
    const analysis = ready({ project: { code: 'i121', name: 'Harbour', exists: false, projectId: null } });
    const sara = { id: 'u2', name: 'Sara', email: 'sara@innovogroup.com', role: 'ENGINEER' as const, status: 'ACTIVE' as const, mustChangePassword: false, projectIds: [] };
    renderImport(ADMIN, {
      analyseUpload: spy(analysis),
      commitImport: spy(run({ projectId: 'p9', createdProject: true })),
      getSyncRun: () => Promise.resolve(run({ projectId: 'p9', createdProject: true })),
      listUsers: () => Promise.resolve({ items: [sara] }),
      setProjectMembers,
    });
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Import 379 submittals' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Choose who can see this project' }));
    await screen.findByText('Nobody added yet');
    const field = screen.getByRole('combobox', { name: 'Who can see this project' });
    await waitFor(() => expect(optionsOf(field)).toEqual(['Sara (sara@innovogroup.com)']));
    chooseOption(field, 'u2');
    fireEvent.click(screen.getByRole('button', { name: 'Save access' }));
    await waitFor(() => expect(setProjectMembers).toHaveBeenCalledWith('p9', { userIds: ['u2'] }));
  });

  it('names a new project after its code when the file has no name', async () => {
    const commitImport = spy(run({ projectId: 'p9' }));
    const analysis = ready({ project: { code: 'i121', name: null, exists: false, projectId: null } });
    renderImport(ADMIN, { analyseUpload: spy(analysis), commitImport });
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Import 379 submittals' }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
    expect(commitImport.mock.calls[0]?.[1]).toEqual({ logType: 'SD', projectCode: 'i121', projectName: 'i121' });
  });

  it('keeps editing the exception: Change reveals the log type select', async () => {
    const commitImport = spy(run());
    renderImport(ENGINEER, { analyseUpload: spy(ready()), commitImport });
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Change the log type' }));
    chooseOption(screen.getByRole('combobox'), 'MS');
    fireEvent.click(screen.getByRole('button', { name: 'Import 379 submittals' }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
    expect(commitImport.mock.calls[0]?.[1]).toMatchObject({ logType: 'MS' });
  });

  it('lists skipped rows in a closed group (five, then Show all)', async () => {
    const skippedRows = Array.from({ length: 7 }, (_, i) => ({
      sheet: 'MAT-WP6-LA',
      row: 11 + i,
      ref: null,
      reason: 'MISSING_MANDATORY' as const,
      fields: ['Submittal Ref. No.'],
    }));
    const counts = { rows: 10, new: 10, changed: 0, removed: 0, unchanged: 0, skipped: 7, toReview: 0, warnings: 0, mepExcluded: 0 };
    renderImport(ENGINEER, { analyseUpload: spy(ready({ counts, skippedRows })) });
    await openUpload();
    chooseFile();
    const group = await screen.findByRole('region', { name: 'Skipped 7 · no Submittal Ref. No.' });
    const toggle = within(group).getByRole('button', { name: 'Skipped 7 · no Submittal Ref. No.' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(within(group).getAllByRole('row')).toHaveLength(6);
    const first = within(group).getAllByRole('row')[1] as HTMLElement;
    expect(within(first).getByRole('cell', { name: 'MAT-WP6-LA' })).toBeTruthy();
    expect(within(first).getByRole('cell', { name: '11' })).toBeTruthy();
    expect(within(first).getByRole('cell', { name: 'No Ref' })).toBeTruthy();
    expect(within(first).getByRole('cell', { name: 'missing a required value (Submittal Ref. No.)' })).toBeTruthy();
    fireEvent.click(within(group).getByRole('button', { name: 'Show all 7' }));
    expect(within(group).getAllByRole('row')).toHaveLength(8);
  });

  it('D33: rows to review are a block of their own, apart from the skipped rows; the Import button counts importable submittals only', async () => {
    const reviewRows = Array.from({ length: 22 }, (_, i) => ({ sheet: 'MS', row: 20 + i, ref: `MS-${100 + i}`, fields: ['Date Submitted'] }));
    const skippedRows = [{ sheet: 'MS', row: 90, ref: null, reason: 'MISSING_MANDATORY' as const, fields: ['Submittal Ref. No.'] }];
    const counts = { rows: 418, new: 418, changed: 0, removed: 0, unchanged: 0, skipped: 1, toReview: 22, warnings: 0, mepExcluded: 0 };
    renderImport(ENGINEER, { analyseUpload: spy(ready({ format: 'LEGACY', counts, skippedRows, reviewRows })) });
    await openUpload();
    chooseFile();
    const review = await screen.findByRole('region', { name: 'Held for review 22' });
    fireEvent.click(within(review).getByRole('button', { name: 'Held for review 22' }));
    expect(within(review).getByText(/not counted until an administrator accepts them/)).toBeTruthy();
    expect(within(review).getByRole('cell', { name: 'MS-100' })).toBeTruthy();
    expect(within(review).getAllByRole('cell', { name: 'Date Submitted' })).toHaveLength(5);
    expect(within(review).queryByRole('cell', { name: '25' })).toBeNull();
    fireEvent.click(within(review).getByRole('button', { name: 'Show all 22' }));
    expect(within(review).getByRole('cell', { name: '41' })).toBeTruthy();
    const skipped = screen.getByRole('region', { name: 'Skipped 1 · no Submittal Ref. No.' });
    fireEvent.click(within(skipped).getByRole('button', { name: 'Skipped 1 · no Submittal Ref. No.' }));
    expect(within(skipped).getByRole('cell', { name: '90' })).toBeTruthy();
    expect(within(skipped).queryByText(/MS-1/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Import 418 submittals' })).toBeTruthy();
  });

  it('refuses a placeholder code with what to do', async () => {
    const refused: AnalysisRefused = {
      outcome: 'REFUSED',
      fileName: 'log.xlsx',
      code: 'PROJECT_CODE_PLACEHOLDER',
      message: 'Placeholder code.',
      project: null,
      logType: null,
    };
    renderImport(ENGINEER, { analyseUpload: spy(refused) });
    await openUpload();
    chooseFile();
    expect(await screen.findByText('This file cannot be imported')).toBeTruthy();
    expect(screen.getByText('Placeholder code.')).toBeTruthy();
    expect(screen.getByText('Set the Project Code in cell C4 and upload again.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Import/ })).toBeNull();
  });

  it('tells a non-admin why an old-format file cannot be imported', async () => {
    const project = { code: 'i121', name: 'Harbour', exists: false, projectId: null };
    renderImport(ENGINEER, { analyseUpload: spy(ready({ format: 'LEGACY', canCommit: false, project })) });
    await openUpload();
    chooseFile();
    expect(await screen.findByText('Only an administrator can import an old-format log.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Import 379 submittals' }).hasAttribute('disabled')).toBe(true);
  });

  it('says when the file is older than the one in use, and imports only by choosing the older file', async () => {
    const olderThanInUse = { fileSavedAt: '2026-10-19T07:00:00.000Z', inUseSavedAt: '2026-12-15T10:00:00.000Z', inUseFileName: 'current.xlsx' };
    const commitImport = spy(run());
    renderImport(ENGINEER, { analyseUpload: spy(ready({ olderThanInUse })), commitImport });
    await openUpload();
    chooseFile();
    const notice = (await screen.findByText('This file is older than the one in use')).closest('[role="alert"]') as HTMLElement;
    expect(notice.getAttribute('data-tone')).toBe('warning');
    expect(within(notice).getByText('This file was saved on 19 Oct 2026. The one in use was saved on 15 Dec 2026.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Import 379 submittals' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Use the older file' }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
  });

  it('shows the times too when both files were saved on one day, and drops the notice for another log', async () => {
    const olderThanInUse = { fileSavedAt: '2026-12-15T07:00:00.000Z', inUseSavedAt: '2026-12-15T10:00:00.000Z', inUseFileName: 'current.xlsx' };
    renderImport(ENGINEER, { analyseUpload: spy(ready({ olderThanInUse })) });
    await openUpload();
    chooseFile();
    expect(await screen.findByText('This file was saved on 15 Dec 2026 · 11:00. The one in use was saved on 15 Dec 2026 · 14:00.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change the log type' }));
    chooseOption(screen.getByRole('combobox'), 'MS');
    expect(screen.queryByText('This file is older than the one in use')).toBeNull();
    expect(screen.getByRole('button', { name: 'Import 379 submittals' })).toBeTruthy();
  });

  it.each([
    [ENGINEER, 'An administrator has to confirm it before it counts. Until then the dashboards stay as they are.', false],
    [ADMIN, 'It counts only after you confirm it. Until then the dashboards stay as they are.', true],
  ] as const)('says a held file is read but not used yet, why, and who decides', async (role, text, decides) => {
    const held = run({ status: 'NEEDS_CONFIRMATION', holds: [{ code: 'LEGACY_SWITCH', message: 'The reason.', legacyRowsToRetire: 905 }] });
    renderImport(role, { analyseUpload: spy(ready()), commitImport: spy(held), getSyncRun: () => Promise.resolve(held) });
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Import 379 submittals' }));
    const result = await screen.findByRole('region', { name: 'File read, not used yet' });
    expect(within(result).getByText(text)).toBeTruthy();
    expect(within(result).getByText('The reason.')).toBeTruthy();
    expect(within(result).queryByRole('link', { name: 'Check and confirm' })?.getAttribute('href') ?? null).toBe(decides ? '/import/files/f1' : null);
    expect(screen.queryByText('Import finished')).toBeNull();
  });

  it('asks to choose the file again when the stored upload expired', async () => {
    const commitImport = vi.fn().mockRejectedValue(problem(410, 'UPLOAD_EXPIRED'));
    renderImport(ENGINEER, { analyseUpload: spy(ready()), commitImport });
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Import 379 submittals' }));
    expect(await screen.findByText(/read too long ago/)).toBeTruthy();
  });
});
