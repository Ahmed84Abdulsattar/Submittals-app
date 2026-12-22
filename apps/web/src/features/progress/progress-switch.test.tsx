import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KpiSummary, MonthStatus, SourceFileRef } from '@innovo/contracts';
import { navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { kpis, project, projectMethods } from '@/shared/project/test-utils';
import { ProgressPage } from './progress-page';
import { api, months } from './test-utils';
import { pickProject } from '@/shared/filters/test-pick-project';
import { withScopeBar } from '@/shared/layout/test-scope';

vi.mock('next/navigation', () => navigationMock('/progress'));

beforeEach(() => {
  resetUrl('project=p1');
  window.sessionStorage.clear();
});
afterEach(cleanup);

const materialFile: SourceFileRef = {
  id: 'f2', projectId: 'p2', logType: 'MS', source: 'UNIFIED', origin: 'UPLOAD', sharepointItemId: null, eTag: null,
  path: '/ms.xlsx', fileName: 'ms.xlsx', lastModified: '2026-10-01T08:00:00.000Z', templateVersion: null,
  profileId: 'unified-ms', status: 'ACTIVE', lastSyncRunId: null,
};
/** A Material-only project: switching to it from a Shop Drawings view also changes the log. */
const materialOnly = { ...project, id: 'p2', code: 'i125', name: 'Marina Heights', sourceFiles: { SD: null, MS: materialFile, AB: null, legacy: [] } };

describe('Progress: project switch that also changes the log (D55)', () => {
  it('keeps the previous figures, dimmed, instead of a skeleton until the new log answers', async () => {
    let answerKpis: (value: KpiSummary) => void = () => undefined;
    let answerMonths: (value: { items: MonthStatus[] }) => void = () => undefined;
    const getKpis = vi.fn((id: string) =>
      id === 'p1' ? Promise.resolve(kpis) : new Promise<KpiSummary>((resolve) => (answerKpis = resolve)),
    );
    const listMonths = vi.fn((id: string) =>
      id === 'p1' ? Promise.resolve({ items: months }) : new Promise<{ items: MonthStatus[] }>((resolve) => (answerMonths = resolve)),
    );
    renderScreen(withScopeBar(<ProgressPage />), { ...api(), ...projectMethods([project, materialOnly]), getKpis, listMonths });
    await screen.findByRole('table', { name: 'Monthly progress, last 12 months' });

    await pickProject('p2');

    await waitFor(() => expect(listMonths).toHaveBeenCalledWith('p2', 'MS'));
    await waitFor(() => expect(getKpis).toHaveBeenCalledWith('p2', { logType: 'MS' }));
    const kept = screen.getByRole('table', { name: 'Monthly progress, last 12 months' });
    expect(kept.closest('[aria-busy="true"]')).not.toBeNull();
    expect(document.querySelector('.ui-skeleton')).toBeNull();

    answerMonths({ items: months });
    answerKpis({ ...kpis });
    await waitFor(() =>
      expect(screen.getByRole('table', { name: 'Monthly progress, last 12 months' }).closest('[aria-busy="true"]')).toBeNull(),
    );
  });
});
