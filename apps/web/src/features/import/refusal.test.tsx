import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnalysisRefused, FieldProblem, ProblemCode } from '@innovo/contracts';
import { ApiError } from '@/shared/api';
import { ADMIN, chooseFile, openUpload, ready, renderImport, run, spy } from './test-utils';

vi.mock('next/navigation', () => ({
  usePathname: () => '/import',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

afterEach(cleanup);

const refusedProblem = (
  status: number,
  code: ProblemCode,
  detail: string,
  errors?: FieldProblem[],
) =>
  new ApiError(status, '/imports/up1/commit', {
    type: 'about:blank',
    title: code,
    status,
    code,
    detail,
    ...(errors ? { errors } : {}),
  });

/** The danger note titled `title` (the shared inline Notice, role alert). */
async function refusalNote(title: string): Promise<HTMLElement> {
  const note = (await screen.findByText(title)).closest('[role="alert"]') as HTMLElement;
  expect(note.getAttribute('data-tone')).toBe('danger');
  return note;
}

async function importOnce() {
  await openUpload();
  chooseFile();
  fireEvent.click(await screen.findByRole('button', { name: 'Import 379 submittals' }));
  return refusalNote('The import was refused');
}

describe('Refused analysis', () => {
  it('shows the real reason and what to do for the template placeholder code, and offers another file only', async () => {
    const refused: AnalysisRefused = {
      outcome: 'REFUSED',
      fileName: 'log.xlsx',
      code: 'PROJECT_CODE_PLACEHOLDER',
      message: 'Project Code iXXX in C4 is the template placeholder.',
      project: null,
      logType: null,
    };
    renderImport(ADMIN, { analyseUpload: spy(refused) });
    await openUpload();
    chooseFile();
    const card = await refusalNote('This file cannot be imported');
    expect(
      within(card).getByText('Project Code iXXX in C4 is the template placeholder.'),
    ).toBeTruthy();
    expect(
      within(card).getByText('Set the Project Code in cell C4 and upload again.'),
    ).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Change and try again' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Import/ })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Choose another file' }));
    expect(await screen.findByText('Drop an Excel log here')).toBeTruthy();
  });
});

describe('Refused import', () => {
  it('old-format log into an archived project: the server reason, the advice, and Change and try again opens the project fields', async () => {
    const commitImport = vi
      .fn()
      .mockRejectedValueOnce(
        refusedProblem(409, 'CONFLICT', 'Project i128 is archived; activate it before importing.', [
          {
            path: 'projectCode',
            message: 'Project i128 is archived; activate it before importing.',
            code: 'PROJECT_ARCHIVED',
          },
        ]),
      )
      .mockResolvedValueOnce(run({ projectId: 'p2' }));
    renderImport(ADMIN, { analyseUpload: spy(ready({ format: 'LEGACY' })), commitImport });
    const card = await importOnce();
    expect(
      within(card).getAllByText('Project i128 is archived; activate it before importing.'),
    ).toHaveLength(1);
    expect(within(card).getByText(/Activate the project on its Projects page first/)).toBeTruthy();
    expect(screen.queryByText('Refused')).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Change and try again' }));
    const code = await screen.findByLabelText('Project Code');
    fireEvent.change(code, { target: { value: 'i130' } });
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Marina' } });
    fireEvent.click(screen.getByRole('button', { name: 'Import 379 submittals' }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(2));
    expect(commitImport.mock.calls[1]).toEqual([
      'up1',
      { logType: 'SD', projectCode: 'i130', projectName: 'Marina' },
    ]);
  });

  it('old-format log of a switched project: Change and try again opens the log type', async () => {
    const commitImport = vi
      .fn()
      .mockRejectedValue(
        refusedProblem(
          409,
          'CONFLICT',
          'Project i128 Material already uses the current template.',
          [
            {
              path: 'logType',
              message: 'Project i128 Material already uses the current template.',
              code: 'LEGACY_UPLOAD_REFUSED',
            },
          ],
        ),
      );
    renderImport(ADMIN, { analyseUpload: spy(ready({ format: 'LEGACY' })), commitImport });
    const card = await importOnce();
    expect(
      within(card).getByText('Project i128 Material already uses the current template.'),
    ).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Change and try again' }));
    expect(await screen.findByRole('combobox', { name: 'Change the log type' })).toBeTruthy();
  });

  it('current-template file into an archived project: no project change in the panel (the code comes from C4)', async () => {
    const commitImport = vi
      .fn()
      .mockRejectedValue(
        refusedProblem(409, 'CONFLICT', 'Project i128 is archived; activate it before importing.', [
          {
            path: 'projectCode',
            message: 'Project i128 is archived; activate it before importing.',
            code: 'PROJECT_ARCHIVED',
          },
        ]),
      );
    renderImport(ADMIN, { analyseUpload: spy(ready()), commitImport });
    await openUpload();
    chooseFile();
    expect(await screen.findByText(/Read from cell C4/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change the project' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Import 379 submittals' }));
    const card = await refusalNote('The import was refused');
    expect(
      within(card).getByText(
        'Activate the project on its Projects page first, then upload the file again.',
      ),
    ).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Change and try again' })).toBeNull();
  });

  it('a file problem: every message the server lists (with its row or cell), no in-app fix, another file', async () => {
    const commitImport = vi
      .fn()
      .mockRejectedValue(
        refusedProblem(
          422,
          'IMPORT_FILE_INVALID',
          'A required column is missing in header row 7.',
          [
            {
              path: 'columns',
              message: 'Column "Rev." was not found in header row 7 of sheet SD.',
              code: 'REQUIRED_COLUMN_MISSING',
            },
          ],
        ),
      );
    renderImport(ADMIN, { analyseUpload: spy(ready()), commitImport });
    const card = await importOnce();
    expect(within(card).getByText('A required column is missing in header row 7.')).toBeTruthy();
    expect(
      within(card).getByText('Column "Rev." was not found in header row 7 of sheet SD.'),
    ).toBeTruthy();
    expect(within(card).getByText(/Add the missing column back/)).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Change and try again' })).toBeNull();
    expect(within(card).getByRole('button', { name: 'Choose another file' })).toBeTruthy();
  });

  it('a rejected run shows its reason instead of a success card', async () => {
    const rejected = run({
      status: 'REJECTED',
      rejectReason: {
        code: 'PROJECT_CODE_MISMATCH',
        message: 'The file says i200 in C4, not i128.',
      },
    });
    renderImport(ADMIN, {
      analyseUpload: spy(ready()),
      commitImport: spy(rejected),
      getSyncRun: () => Promise.resolve(rejected),
    });
    const card = await importOnce();
    expect(within(card).getByText('The file says i200 in C4, not i128.')).toBeTruthy();
    expect(within(card).getByText(/Correct the Project Code in cell C4/)).toBeTruthy();
    expect(screen.queryByText('Import finished')).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Change and try again' })).toBeNull();
  });

  it('a rejected old-format run with the wrong project: Change and try again opens the project fields', async () => {
    const rejected = run({
      status: 'REJECTED',
      source: 'LEGACY',
      rejectReason: {
        code: 'PROJECT_CODE_MISMATCH',
        message: 'The rows name project i200, not i128.',
      },
    });
    renderImport(ADMIN, {
      analyseUpload: spy(ready({ format: 'LEGACY' })),
      commitImport: spy(rejected),
      getSyncRun: () => Promise.resolve(rejected),
    });
    const card = await importOnce();
    fireEvent.click(within(card).getByRole('button', { name: 'Change and try again' }));
    expect(await screen.findByLabelText('Project Code')).toBeTruthy();
  });
});

describe('Blocked before import (the analysis says so)', () => {
  it('archived project: the server sentence, what to do, and Import is off', async () => {
    const blockedReason = {
      code: 'PROJECT_ARCHIVED' as const,
      message: 'Project i128 is archived; activate it before importing.',
    };
    const commitImport = spy(run());
    renderImport(ADMIN, {
      analyseUpload: spy(ready({ canCommit: false, blockedReason })),
      commitImport,
    });
    await openUpload();
    chooseFile();
    const sentence = await screen.findByText(
      'Project i128 is archived; activate it before importing. An administrator can activate the project on the Projects page, then import the file again.',
    );
    // The shared inline note, warning tone, titled with what is wrong.
    const note = sentence.closest('[role="alert"]') as HTMLElement;
    expect(note.getAttribute('data-tone')).toBe('warning');
    expect(within(note).getByText('This file cannot be imported into this project now')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Import 379 submittals' }).hasAttribute('disabled'),
    ).toBe(true);
  });

  it('switched log: says to upload the unified file; typing another Project Code lifts the block', async () => {
    const blockedReason = {
      code: 'LEGACY_UPLOAD_REFUSED' as const,
      message:
        'This project has switched to the unified file for this log; legacy uploads are closed.',
    };
    const commitImport = spy(run());
    renderImport(ADMIN, {
      analyseUpload: spy(ready({ format: 'LEGACY', canCommit: false, blockedReason })),
      commitImport,
    });
    await openUpload();
    chooseFile();
    expect(
      await screen.findByText(
        /legacy uploads are closed\. Upload the current-template \(unified\) file/,
      ),
    ).toBeTruthy();
    const importButton = screen.getByRole('button', { name: 'Import 379 submittals' });
    expect(importButton.hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Change the project' }));
    fireEvent.change(screen.getByLabelText('Project Code'), { target: { value: 'i130' } });
    expect(screen.queryByText(/legacy uploads are closed/)).toBeNull();
    expect(importButton.hasAttribute('disabled')).toBe(false);
    fireEvent.click(importButton);
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
    expect(commitImport.mock.calls[0]?.[1]).toMatchObject({ projectCode: 'i130' });
  });

  it('shows the warning as a card and keeps Import on when there is no block', async () => {
    renderImport(ADMIN, { analyseUpload: spy(ready()) });
    await openUpload();
    chooseFile();
    expect(
      (await screen.findByRole('button', { name: 'Import 379 submittals' })).hasAttribute(
        'disabled',
      ),
    ).toBe(false);
    expect(
      screen.queryByText('This file cannot be imported into this project now'),
    ).toBeNull();
  });
});
