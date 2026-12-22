import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SourceFileRef } from '@innovo/contracts';
import { currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { withScopeBar } from '@/shared/layout/test-scope';
import { project, projectMethods } from '@/shared/project/test-utils';
import { ProgressPage } from './progress-page';
import { api, monthsList } from './test-utils';

vi.mock('next/navigation', () => navigationMock('/progress'));

beforeEach(() => {
  resetUrl('project=p1');
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('Progress: log type', () => {
  const materialFile: SourceFileRef = {
    id: 'f2', projectId: 'p1', logType: 'MS', source: 'UNIFIED', origin: 'UPLOAD', sharepointItemId: null, eTag: null,
    path: '/ms.xlsx', fileName: 'ms.xlsx', lastModified: '2026-10-01T08:00:00.000Z', templateVersion: null,
    profileId: 'unified-ms', status: 'ACTIVE', lastSyncRunId: null,
  };

  it('opens on the log the project has and offers no switch for it', async () => {
    const listMonths = vi.fn(api().listMonths);
    const materialOnly = { ...project, sourceFiles: { SD: null, MS: materialFile, AB: null, legacy: [] } };
    renderScreen(withScopeBar(<ProgressPage />), { ...api(), ...projectMethods([materialOnly]), listMonths });
    await monthsList();
    expect(listMonths).toHaveBeenCalledWith('p1', 'MS');
    // One log only: the scope bar states it, no segmented control at all (a lone "Materials" pill looked like a button).
    expect(screen.queryByRole('radiogroup', { name: 'Log' })).toBeNull();
  });

  it('offers every log in the scope bar, one at a time, when the project has no file yet, with no combined option (D40)', async () => {
    renderScreen(withScopeBar(<ProgressPage />), api());
    await monthsList();
    const log = screen.getByRole('radiogroup', { name: 'Log' });
    expect(within(log).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Shop Drawings', 'Materials', 'As Built']);
    expect(within(log).getByRole('radio', { name: 'Shop Drawings' }).getAttribute('aria-checked')).toBe('true');
  });

  it('switches to As Built in the scope bar and keeps it in the URL', async () => {
    const listMonths = vi.fn(api().listMonths);
    renderScreen(withScopeBar(<ProgressPage />), { ...api(), listMonths });
    await monthsList();
    fireEvent.click(screen.getByRole('radio', { name: 'As Built' }));
    await waitFor(() => expect(listMonths).toHaveBeenLastCalledWith('p1', 'AB'));
    expect(currentSearch().get('logType')).toBe('AB');
  });
});
