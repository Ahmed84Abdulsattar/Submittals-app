import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { AnalysisMappingRequired } from '@innovo/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN, chooseFile, openUpload, renderImport, run, spy } from './test-utils';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/import', useRouter: () => ({ replace, push: vi.fn() }) }));
afterEach(cleanup);

const headers = [
  { column: 1, letter: 'A', header: 'Ref' },
  { column: 2, letter: 'B', header: 'Rev' },
  { column: 3, letter: 'C', header: 'Code' },
];
const detected: AnalysisMappingRequired = {
  outcome: 'MAPPING_REQUIRED',
  format: 'LEGACY',
  project: null,
  canCommit: true,
  expiresAt: '2026-11-19T09:00:00.000Z',
  uploadId: 'u1',
  fileName: 'old.xlsx',
  logType: 'SD',
  sheet: 'Log',
  sheets: [{ name: 'Log', headerRow: 4, logType: 'SD', headers, proposed: { submittalRef: 'Ref', revision: 'Rev' }, missing: ['status'], sampleRows: [['S-001', '0', 'A'], ['S-002', '1', 'B']] }],
  fields: [
    { field: 'submittalRef', label: 'Submittal Ref. No.', required: true },
    { field: 'revision', label: 'Rev.', required: true },
    { field: 'status', label: 'Consultant code', required: true },
    { field: 'remarks', label: 'Remarks', required: false },
  ],
};

async function upload(methods = {}) {
  renderImport(ADMIN, { listMappingProfiles: () => Promise.resolve({ items: [] }), listUsers: () => Promise.resolve({ items: [] }), ...methods });
  await openUpload();
  chooseFile();
}

const importButton = () => screen.findByRole('button', { name: 'Import' });

describe('Match the columns', () => {
  it('opens with the proposal, highlights the missing required field and blocks saving', async () => {
    await upload({ analyseUpload: spy(detected) });
    expect(await screen.findByText('Match the columns')).toBeTruthy();
    expect(screen.getByText('Sheet "Log", headers in row 4')).toBeTruthy();
    expect((screen.getByLabelText(/Submittal Ref. No./) as HTMLSelectElement).value).toBe('Ref');
    expect(screen.getByText('Choose the column for this field.')).toBeTruthy();
    expect((await importButton()).hasAttribute('disabled')).toBe(true);
  });

  it('previews the first rows as mapped', async () => {
    await upload({ analyseUpload: spy(detected) });
    await screen.findByText('Match the columns');
    expect(screen.getByText('S-002')).toBeTruthy();
    expect(screen.queryByText('B')).toBeNull();
    fireEvent.change(screen.getByLabelText(/Consultant code/), { target: { value: 'Code' } });
    expect(screen.getByText('B')).toBeTruthy();
  });

  it('asks for the project code and name of an old-format file, then sends the mapping by header text', async () => {
    const commitImport = spy(run({ source: 'LEGACY' }));
    await upload({ analyseUpload: spy(detected), commitImport });
    await screen.findByText('Match the columns');
    fireEvent.change(screen.getByLabelText(/Consultant code/), { target: { value: 'Code' } });
    fireEvent.change(screen.getByLabelText('Project Code'), { target: { value: 'i121' } });
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Harbour' } });
    fireEvent.click(await importButton());
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
    expect(commitImport.mock.calls[0]).toEqual([
      'u1',
      {
        logType: 'SD',
        projectCode: 'i121',
        projectName: 'Harbour',
        mapping: { sheet: 'Log', headerRow: 4, columns: { submittalRef: 'Ref', revision: 'Rev', status: 'Code' } },
      },
    ]);
  });

  it('does not import before the project code is typed', async () => {
    const commitImport = spy(run());
    await upload({ analyseUpload: spy(detected), commitImport });
    await screen.findByText('Match the columns');
    fireEvent.change(screen.getByLabelText(/Consultant code/), { target: { value: 'Code' } });
    fireEvent.click(await importButton());
    expect(await screen.findByText('Enter the Project Code.')).toBeTruthy();
    expect(commitImport).not.toHaveBeenCalled();
  });

  it('refuses one header for two fields', async () => {
    await upload({ analyseUpload: spy(detected) });
    await screen.findByText('Match the columns');
    fireEvent.change(screen.getByLabelText(/Consultant code/), { target: { value: 'Ref' } });
    expect(screen.getAllByText('This column is used for another field.').length).toBe(2);
    expect((await importButton()).hasAttribute('disabled')).toBe(true);
  });

  it('prefills the project from the file name and keeps the inputs behind Change', async () => {
    const commitImport = spy(run({ source: 'LEGACY' }));
    const hint = { ...detected, project: { code: 'i121', name: null, exists: true, projectId: 'p1' } };
    await upload({ analyseUpload: spy(hint), commitImport });
    await screen.findByText('Match the columns');
    expect(screen.queryByLabelText('Project Code')).toBeNull();
    expect(screen.getByText('i121')).toBeTruthy();
    expect(screen.getByText('Existing project')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Consultant code/), { target: { value: 'Code' } });
    fireEvent.click(await importButton());
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
    expect(commitImport.mock.calls[0]?.[1]).toMatchObject({ projectCode: 'i121' });
  });
});
