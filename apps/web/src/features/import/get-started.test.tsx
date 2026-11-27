import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN, VIEWER, chooseFile, openUpload, ready, renderImport, run, spy } from './test-utils';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/import', useRouter: () => ({ replace, push: vi.fn() }) }));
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
});
