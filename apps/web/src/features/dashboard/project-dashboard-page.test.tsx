import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardCheck, SourceFileRef } from '@innovo/contracts';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { RouteTransitionProvider } from '@/shared/layout/route-transition';
import { kpis, project, projectMethods } from '@/shared/project/test-utils';
import { ScopeBar } from '@/shared/layout/scope-bar';
import { ProjectDashboardPage } from './project-dashboard-page';

let pathname = '/';
vi.mock('next/navigation', () => ({ ...navigationMock('/'), usePathname: () => pathname }));

/** jsdom has no layout engine: the v2 charts measure their card with a ResizeObserver (see packages/ui test setup). */
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeAll(() => vi.stubGlobal('ResizeObserver', ResizeObserverStub));
beforeEach(() => {
  pathname = '/';
  resetUrl();
});
afterEach(cleanup);

const msFile: SourceFileRef = {
  id: 'f1',
  projectId: 'p1',
  logType: 'MS',
  source: 'UNIFIED',
  origin: 'UPLOAD',
  sharepointItemId: null,
  eTag: null,
  path: 'i128-ms.xlsx',
  fileName: 'i128-ms.xlsx',
  lastModified: '2026-10-19T09:00:00.000Z',
  templateVersion: null,
  profileId: null,
  status: 'ACTIVE',
  lastSyncRunId: null,
};


/** The facts of the title block (the h1's header). */
const facts = () => screen.getByRole('heading', { level: 1 }).closest('header') as HTMLElement;

/** The ledger first shows a loading state; the figures are in once the approved count appears. */
const loaded = () => screen.findByTestId('kpi-approved-count');

describe('Project dashboard', () => {
  it('shows the project named in the route with its KPIs', async () => {
    const getKpis = vi.fn(() => Promise.resolve(kpis));
    renderScreen(<ProjectDashboardPage projectCode="I128" />, { getKpis });
    expect(await screen.findByRole('heading', { name: 'Project i128' })).toBeTruthy();
    await loaded();
    expect(getKpis).toHaveBeenCalledWith('p1', { logType: 'SD' });
  });

  it('shows the facts in the title block: total, review days, rejection target and the Excel saved time of the log', async () => {
    resetUrl('logType=MS');
    const withFiles = { ...project, sourceFiles: { ...project.sourceFiles, MS: msFile } };
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([withFiles]), getKpis: () => Promise.resolve(kpis) });
    await loaded();
    expect(await screen.findByText('Rev 0 14 · Resub 7')).toBeTruthy();
    expect(within(facts()).getByText('10%')).toBeTruthy();
    expect(within(facts()).getByText('19 Oct 2026 · 13:00')).toBeTruthy();
    expect(within(facts()).getByText('Excel saved')).toBeTruthy();
    expect(screen.getByTestId('kpi-total-value').textContent).toBe('1,695');
    expect(screen.getByTestId('dashboard-log').textContent).toBe('Materials');
  });

  it('says how old the Excel is, marked once it is older than the project allows', async () => {
    resetUrl('logType=MS');
    const withAge = (days: number, old: boolean) => ({
      ...project, sourceFiles: { ...project.sourceFiles, MS: msFile }, excelAge: { ...project.excelAge, MS: { days, old } },
    });
    const show = (p: typeof project) =>
      renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([p]), getKpis: () => Promise.resolve(kpis) });
    const first = show(withAge(3, false));
    expect((await screen.findByTestId('excel-age')).textContent).toBe(' · 3 days ago');
    first.unmount();
    show(withAge(9, true));
    expect((await screen.findByTestId('excel-age')).textContent).toContain('9 days ago. Older than the 7 days set for this project');
  });

  it('says whether the log agrees with the Excel Dashboard, and names the figures that differ', async () => {
    resetUrl('logType=MS');
    const withCheck = (check: DashboardCheck | null) => ({ ...project, dashboardCheck: { ...project.dashboardCheck, MS: check } });
    const show = (p: typeof project) =>
      renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([p]), getKpis: () => Promise.resolve(kpis) });
    const same = { figure: 'approved', excel: 25, app: 25, agrees: true } as const;
    const first = show(withCheck({ result: 'AGREES', figures: [same] }));
    expect((await screen.findByTestId('excel-check')).textContent).toContain('Agrees with the Excel Dashboard');
    first.unmount();
    const figures = [{ figure: 'total', excel: 1034, app: 1031, agrees: false }, same, { figure: 'approvalRate', excel: 0.382, app: 0.419, agrees: false }] as const;
    const second = show(withCheck({ result: 'DIFFERS', figures: [...figures] }));
    const text = (await screen.findByTestId('excel-check')).textContent;
    expect(text).toContain('Differs from the Excel Dashboard. Total: Excel 1,034, app 1,031 · Approval rate: Excel 38.2%, app 41.9%');
    expect(text).not.toContain('Approved');
    second.unmount();
    show(withCheck(null));
    await loaded();
    expect(screen.queryByTestId('excel-check')).toBeNull();
  });

  it('says "No file yet" for a project without a file, on every log', async () => {
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { getKpis: () => Promise.resolve(kpis) });
    await loaded();
    expect(await screen.findByText('No file yet')).toBeTruthy();
    // Project and log are chosen in the scope bar, not on the page (ADR-0026).
    expect(screen.queryByRole('radiogroup', { name: 'Log' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Project' })).toBeNull();
  });

  it('shows when an old-format log was uploaded (it has no saved time), not "No file yet"', async () => {
    resetUrl('logType=MS');
    const old = { ...msFile, source: 'LEGACY' as const, origin: 'LEGACY_UPLOAD' as const, templateVersion: null };
    const files = [{ ...old, id: 'f-old', status: 'SUPERSEDED' as const, lastModified: '2026-10-25T09:00:00.000Z' }, old];
    const onOldFormat = { ...project, sourceFiles: { ...project.sourceFiles, legacy: files } };
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([onOldFormat]), getKpis: () => Promise.resolve(kpis) });
    await loaded();
    expect(await within(facts()).findByText('Excel uploaded')).toBeTruthy();
    expect(within(facts()).getByText('19 Oct 2026 · 13:00')).toBeTruthy();
    expect(within(facts()).queryByText('No file yet')).toBeNull();
  });

  it('opens a Materials-only project on Materials, shown in the scope bar as its one log (no switch)', async () => {
    pathname = '/projects/i128';
    const withFiles = { ...project, sourceFiles: { ...project.sourceFiles, MS: msFile } };
    const getKpis = vi.fn(() => Promise.resolve(kpis));
    const page = (
      <>
        <ScopeBar />
        <ProjectDashboardPage projectCode="i128" />
      </>
    );
    renderScreen(page, { ...projectMethods([withFiles]), getKpis });
    await loaded();
    await waitFor(() => expect(currentSearch().get('logType')).toBe('MS'));
    expect(getKpis).toHaveBeenLastCalledWith('p1', { logType: 'MS' });
    expect(await screen.findByText('19 Oct 2026 · 13:00')).toBeTruthy();
    // One log: no switch, the log is stated as text (D53).
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('group', { name: 'Log' }).textContent).toContain('Materials');
  });

  it('opens the register for the project on what a figure counts, keeping the dashboard filters', async () => {
    resetUrl('logType=MS');
    renderScreen(<ProjectDashboardPage projectCode="I128" />, { getKpis: () => Promise.resolve(kpis) });
    await loaded();
    const approved = within(screen.getByTestId('kpi-approved')).getByRole('button', { name: /^Approved/ });
    expect(approved.getAttribute('aria-label')).toBe('Approved 95.2%');
    fireEvent.click(approved);
    expect(currentPath()).toBe('/submittals');
    expect(currentSearch().get('project')).toBe('p1');
    expect(currentSearch().get('status')).toBe('A,B');
    expect(currentSearch().get('logType')).toBe('MS');
    fireEvent.click(within(screen.getByTestId('kpi-overdue')).getByRole('button', { name: /^Overdue/ }));
    expect(currentSearch().get('overdue')).toBe('true');
  });

  it('opens the register on a bar and on a letter of the status split', async () => {
    const bar = kpis.byDiscipline.find((b) => b.total > 0);
    const slice = kpis.statusDistribution.find((x) => x.count > 0);
    renderScreen(<ProjectDashboardPage projectCode="I128" />, { getKpis: () => Promise.resolve(kpis) });
    await loaded();
    const list = screen.getByRole('list', { name: 'By discipline' });
    fireEvent.click(within(list).getByRole('button', { name: new RegExp(`^${bar?.label}:`) }));
    expect(currentPath()).toBe('/submittals');
    expect(currentSearch().get('discipline')).toBe(bar?.label);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${slice?.status} .*: \\d`) }));
    expect(currentSearch().get('status')).toBe(slice?.status);
  });

  it('offers the register from the "How is this counted?" popover', async () => {
    renderScreen(<ProjectDashboardPage projectCode="I128" />, { getKpis: () => Promise.resolve(kpis) });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'How is Revise / rejected counted?' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open these in the register' }));
    expect(currentSearch().get('status')).toBe('C,D');
  });

  it('says so when the project does not exist', async () => {
    renderScreen(<ProjectDashboardPage projectCode="zzz" />, {});
    expect(await screen.findByText('Project not found')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to All projects' }).getAttribute('href')).toBe('/');
  });

  it('shows the page progress bar at once when a figure opens the register of this project', async () => {
    renderScreen(<RouteTransitionProvider><ProjectDashboardPage projectCode="i128" /></RouteTransitionProvider>, {
      getKpis: () => Promise.resolve(kpis),
    });
    await loaded();
    expect(screen.queryByRole('progressbar', { name: 'Loading the page' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Approved / }));
    expect(screen.getByRole('progressbar', { name: 'Loading the page' })).toBeTruthy();
    expect(currentPath()).toBe('/submittals');
  });
});
