import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/api';
import { refusalOfError } from './lib/refusal';
import { refusalMessages } from './refusal-messages';
import { ENGINEER, chooseFile, openUpload, ready, renderImport, run, spy } from './test-utils';
import { chooseOption, optionsOf } from '@/shared/test/choose-option';

vi.mock('next/navigation', () => ({ usePathname: () => '/import', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

afterEach(cleanup);

const optionNames = (select: HTMLElement) =>
  optionsOf(select);

describe('As Built uploads (D41)', () => {
  it('shows a detected As Built log and imports it as As Built', async () => {
    const commitImport = spy(run());
    renderImport(ENGINEER, { analyseUpload: spy(ready({ logType: 'AB', sheets: [{ name: 'AB Log', rows: 381, used: true }] })), commitImport });
    await openUpload();
    chooseFile();
    const detected = await screen.findByLabelText('Detected in the file');
    expect(within(detected).getByText('As Built')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Import 379 submittals' }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
    expect(commitImport.mock.calls[0]?.[1]).toMatchObject({ logType: 'AB' });
  });

  it('offers As Built for a current-template file', async () => {
    const commitImport = spy(run());
    renderImport(ENGINEER, { analyseUpload: spy(ready()), commitImport });
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Change the log type' }));
    const select = screen.getByRole('combobox', { name: 'Change the log type' });
    expect(optionNames(select)).toEqual(['Shop Drawings', 'Materials', 'As Built']);
    chooseOption(select, 'AB');
    fireEvent.click(screen.getByRole('button', { name: 'Import 379 submittals' }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
    expect(commitImport.mock.calls[0]?.[1]).toMatchObject({ logType: 'AB' });
  });

  it('never offers As Built for an old-format file (no old-format As Built importer)', async () => {
    renderImport(ENGINEER, { analyseUpload: spy(ready({ format: 'LEGACY' })) });
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Change the log type' }));
    const select = screen.getByRole('combobox', { name: 'Change the log type' });
    expect(optionNames(select)).toEqual(['Shop Drawings', 'Materials']);
  });
});

describe('LEGACY_AS_BUILT refusal', () => {
  it('names the reason, says what to do and opens the log type', () => {
    const error = new ApiError(400, '/x', {
      type: 'about:blank',
      title: 'VALIDATION_FAILED',
      status: 400,
      code: 'VALIDATION_FAILED',
      errors: [{ code: 'LEGACY_AS_BUILT', message: 'There is no old-format As Built log.', path: 'logType' }],
    });
    expect(refusalOfError(error)).toEqual({
      reasons: ['There is no old-format As Built log.'],
      advice: refusalMessages.advice.LEGACY_AS_BUILT,
      fix: 'logType',
    });
  });
});
