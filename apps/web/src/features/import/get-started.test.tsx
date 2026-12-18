import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { SyncRun } from '@innovo/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN, VIEWER, chooseFile, openUpload, ready, renderImport, run, spy } from './test-utils';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/import', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace, push: vi.fn() }) }));
afterEach(() => {
  cleanup();
  replace.mockReset();
});

const empty = (extra = {}) => ({
  listProjects: () => Promise.resolve({ items: [] }),
  listUsers: () => Promise.resolve({ items: [] }),
  listMappingProfiles: () => Promise.resolve({ items: [] }),
  ...extra,
});

describe('Get started (no project yet)', () => {
  it('shows the Upload Excel button in the header and a first-upload action to an admin', async () => {
    renderImport(ADMIN, empty());
    expect(await screen.findByText('Get started')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Upload Excel' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Upload your first log' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull();
  });

  it('offers nothing to upload to a viewer', async () => {
    renderImport(VIEWER, empty());
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(screen.queryByText('Get started')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Upload Excel' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull();
  });

  it('imports a file without any project chosen: the project comes from the file', async () => {
    const analysis = ready({ project: { code: 'i300', name: 'New tower', exists: false, projectId: null } });
    const commitImport = spy(run({ projectId: 'p9', createdProject: true }));
    renderImport(ADMIN, empty({ analyseUpload: spy(analysis), commitImport, getSyncRun: () => Promise.resolve(run({ projectId: 'p9', createdProject: true })) }));
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Import 379 submittals' }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/import?project=p9', { scroll: false }));
    expect(await screen.findByText('Import finished')).toBeTruthy();
  });

  const finish = async (counts: Partial<SyncRun['counts']>) => {
    const done = run({ projectId: 'p9', counts: { ...run().counts, ...counts } });
    const analysis = ready({ project: { code: 'i300', name: 'New tower', exists: false, projectId: null } });
    renderImport(ADMIN, empty({ analyseUpload: spy(analysis), commitImport: spy(done), getSyncRun: () => Promise.resolve(done) }));
    await openUpload();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: 'Import 379 submittals' }));
    expect(await screen.findByText('Import finished')).toBeTruthy();
  };

  it('a first file: the rows it brought, with MEP and skipped rows apart (not the rows read)', async () => {
    await finish({ rows: 491, new: 159, changed: 0, unchanged: 0, removed: 0, skipped: 332, mepExcluded: 330, skippedByReason: { MEP_EXCLUDED: 330, MISSING_MANDATORY: 2 } });
    expect(await screen.findByText(/^159 rows imported into /)).toBeTruthy();
    expect(screen.getByText('330 MEP rows excluded · 2 rows skipped.')).toBeTruthy();
  });

  it('a new version of a log: only what changed since the previous file, never the total', async () => {
    await finish({ rows: 500, new: 5, changed: 3, unchanged: 490, removed: 2 });
    expect(await screen.findByText(/ updated: 5 new rows, 3 changed, 2 removed\.$/)).toBeTruthy();
    expect(screen.getByText('490 rows unchanged.')).toBeTruthy();
  });

  it('the same file again: says nothing changed', async () => {
    await finish({ rows: 500, new: 0, changed: 0, unchanged: 500, removed: 0 });
    expect(await screen.findByText(/ is up to date: no rows changed since the previous file\.$/)).toBeTruthy();
  });
});
