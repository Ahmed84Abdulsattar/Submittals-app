import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Permission } from '@innovo/contracts';
import { VIEWER, meWith, renderRegister } from '../test/harness';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

afterEach(cleanup);

const noProject = (permissions: Permission[]) =>
  renderRegister({
    listProjects: () => Promise.resolve({ items: [] }),
    getMe: () => Promise.resolve(meWith(permissions)),
  });

describe('register with no project', () => {
  it('offers a Go to Import and sync button to users who can upload', async () => {
    noProject([...VIEWER, 'sync:run']);
    expect(await screen.findByRole('button', { name: 'Go to Import and sync' })).toBeTruthy();
    expect(screen.getByText('No submittals yet')).toBeTruthy();
    expect(screen.getByText('Upload a log on the Import page to see its submittals here.')).toBeTruthy();
  });

  it('tells other users to ask an administrator, with no button', async () => {
    noProject(VIEWER);
    expect(await screen.findByText('Ask an administrator to upload a log.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Go to Import and sync' })).toBeNull();
  });
});
