import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KpiSummary } from '@innovo/contracts';
import { renderScreen } from '@/shared/filters/test-utils';
import { followHistory } from '@/shared/navigation/follow-history';
import { kpis, project, projectMethods } from '@/shared/project/test-utils';
import { projectCodeOf } from './lib/project-link';
import { ProjectDashboardPage } from './project-dashboard-page';

/** next/navigation whose pathname and query follow the History API, as the Next router does (D55). */
const nav = vi.hoisted(() => ({ listeners: new Set<() => void>(), push: vi.fn() }));
vi.mock('next/navigation', () => {
  const subscribe = (l: () => void) => {
    nav.listeners.add(l);
    return () => nav.listeners.delete(l);
  };
  const href = () => `${window.location.pathname}${window.location.search}`;
  return {
    usePathname: () => useSyncExternalStore(subscribe, () => window.location.pathname),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)),
    useRouter: () => ({ push: nav.push, replace: nav.push, href }),
  };
});

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const second = { ...project, id: 'p2', code: 'i125', name: 'Marina Heights' };
const history = followHistory(() => nav.listeners.forEach((l) => l()));

beforeAll(() => vi.stubGlobal('ResizeObserver', ResizeObserverStub));
beforeEach(() => history.silentReplace('/projects/i128'));
afterEach(() => {
  cleanup();
  nav.push.mockReset();
});

describe('Project dashboard project switch (D55)', () => {
  it('reads the project code from a dashboard path only', () => {
    expect(projectCodeOf('/projects/i125')).toBe('i125');
    expect(projectCodeOf('/projects/i%20125/')).toBe('i 125');
    expect(projectCodeOf('/projects/i125/settings')).toBeNull();
    expect(projectCodeOf('/')).toBeNull();
  });

  it('switches in the browser: new history entry, no router navigation, previous figures dimmed until the new ones', async () => {
    let answer: (value: KpiSummary) => void = () => undefined;
    const getKpis = vi.fn((id: string) =>
      id === 'p1' ? Promise.resolve(kpis) : new Promise<KpiSummary>((resolve) => (answer = resolve)),
    );
    const push = vi.spyOn(window.history, 'pushState');
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([project, second]), getKpis });
    await screen.findByTestId('kpi-approved-count');
    await screen.findByRole('option', { name: 'Marina Heights' });

    fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'p2' } });

    expect(push).toHaveBeenCalledWith(null, '', '/projects/i125');
    expect(nav.push).not.toHaveBeenCalled();
    expect(await screen.findByRole('heading', { level: 1, name: 'Marina Heights' })).toBeTruthy();
    await waitFor(() => expect(getKpis).toHaveBeenCalledWith('p2', { logType: 'SD' }));
    const kept = screen.getByTestId('kpi-approved-count');
    expect(kept.closest('[aria-busy="true"]')).not.toBeNull();
    expect(document.querySelector('.ui-skeleton')).toBeNull();

    answer({ ...kpis });
    await waitFor(() => expect(screen.getByTestId('kpi-approved-count').closest('[aria-busy="true"]')).toBeNull());
    expect((screen.getByLabelText('Project') as HTMLSelectElement).value).toBe('p2');
  });
});
