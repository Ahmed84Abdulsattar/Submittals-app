import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KpiSummary, ProjectImage, ProjectList } from '@innovo/contracts';
import { navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { kpis, project, projectMethods, summaryOf } from '@/shared/project/test-utils';
import { DashboardPage } from './dashboard-page';
import { ProjectDashboardPage } from './project-dashboard-page';

vi.mock('next/navigation', () => navigationMock('/'));

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeAll(() => vi.stubGlobal('ResizeObserver', ResizeObserverStub));
beforeEach(() => resetUrl());
afterEach(cleanup);

const image: ProjectImage = {
  url: '/api/projects/p1/image?size=banner&v=2',
  thumbUrl: '/api/projects/p1/image?size=thumb&v=2',
  focalX: 0.5,
  focalY: 0.35,
  width: 1600,
  height: 900,
  updatedAt: '2026-11-20T08:00:00.000Z',
};

const report: KpiSummary = { ...kpis, monthlyProgress: { ...kpis.monthlyProgress, reportMonth: '2026-11' } };

const palm = { ...project, client: 'Palm Developments', image };
const pending = { ...project, id: 'p2', code: 'i200', name: 'Project i200', status: 'PENDING' as const, image: null };
const marina = { ...project, id: 'p3', code: 'i125', name: 'Marina Heights', image: null };

function renderPortfolio() {
  const list: ProjectList = { items: [palm, pending, marina].map(summaryOf) };
  return renderScreen(<DashboardPage />, {
    listPortfolioProjects: () => Promise.resolve(list),
    getPortfolioKpis: () => Promise.resolve(report),
  });
}

/** The photo banner the page's h1 sits in. */
function bannerOf(heading: HTMLElement): HTMLElement {
  const banner = heading.closest('header');
  if (!banner) throw new Error('The h1 is not inside a banner');
  return banner;
}

const loaded = () => screen.findByTestId('kpi-approved-count');

describe('Project dashboard banner (D43)', () => {
  it('opens with the photo banner: code badge, report month, the name as h1, client and log as the subtitle', async () => {
    resetUrl('logType=MS');
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([palm]), getKpis: () => Promise.resolve(report) });
    await loaded();
    const banner = bannerOf(await screen.findByRole('heading', { level: 1, name: 'Project i128' }));
    expect(within(banner).getByText('i128')).toBeTruthy();
    expect(within(banner).getByText('November 2026')).toBeTruthy();
    expect(banner.querySelector('.ui-photo-subtitle')?.textContent).toBe('Palm Developments · Materials register');
    // The banner rendition, whole: no crop position.
    const photo = banner.querySelector('img');
    expect(photo?.getAttribute('src')).toBe(image.url);
    expect(photo?.classList.contains('ui-photo-whole')).toBe(true);
    expect(screen.getByTestId('dashboard-log').textContent).toBe('Materials');
  });

  it('keeps the facts of the old title block under the banner', async () => {
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([palm]), getKpis: () => Promise.resolve(report) });
    await loaded();
    const facts = screen.getByRole('region', { name: 'Project facts' });
    expect(await within(facts).findByText('Rev 0 14 · Resub 7')).toBeTruthy();
    expect(within(facts).getByText('10%')).toBeTruthy();
    expect(within(facts).getByText('No file yet')).toBeTruthy();
    expect(within(facts).getByTestId('kpi-total-value').textContent).toBe('1,695');
  });

  it('names only the log when the file names no client', async () => {
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { getKpis: () => Promise.resolve(report) });
    await loaded();
    const banner = bannerOf(screen.getByRole('heading', { level: 1, name: 'Project i128' }));
    expect(within(banner).getByText('Shop Drawings register')).toBeTruthy();
    // No photo: the brand surface only, no image and no spinner.
    expect(banner.querySelector('img')).toBeNull();
    expect(within(banner).queryByRole('status')).toBeNull();
  });
});

describe('Portfolio banner: one project at a time (D43, Dec 2026)', () => {
  it('heads the page with ALL PROJECTS, the month, the title and the active projects of the log', async () => {
    renderPortfolio();
    await loaded();
    const banner = bannerOf(screen.getByRole('heading', { level: 1, name: 'Portfolio' }));
    expect(within(banner).getByText('All projects')).toBeTruthy();
    expect(within(banner).getByText('November 2026')).toBeTruthy();
    // D54: the caption is folded into the subtitle (what the figures are of, the time zone once).
    await waitFor(() =>
      expect(banner.querySelector('.ui-photo-subtitle')?.textContent).toBe(
        '2 active projects · Shop Drawings · 1,695 latest submittals · Times in UTC',
      ),
    );
  });

  it('shows ONE active project at a time, as a link to it on the log in view, and steps to the next', async () => {
    resetUrl('logType=AB');
    renderPortfolio();
    await loaded();
    const banner = bannerOf(screen.getByRole('heading', { level: 1, name: 'Portfolio' }));
    const shown = () => within(banner).getByRole('link', { name: /Open project/ });
    await waitFor(() => expect(shown().getAttribute('href')).toBe('/projects/i128?logType=AB'));
    expect(shown().textContent).toBe('i128Project i128Open project');
    expect(banner.querySelectorAll('img')).toHaveLength(1);
    expect(within(banner).getByRole('button', { name: 'i128 Project i128' }).getAttribute('aria-current')).toBe('true');
    fireEvent.click(within(banner).getByRole('button', { name: 'Next project' }));
    expect(shown().getAttribute('href')).toBe('/projects/i125?logType=AB');
    expect(within(banner).getByRole('button', { name: 'i128 Project i128' }).getAttribute('aria-current')).toBeNull();
    fireEvent.click(within(banner).getByRole('button', { name: 'Next project' }));
    expect(shown().getAttribute('href')).toBe('/projects/i128?logType=AB');
    fireEvent.click(within(banner).getByRole('button', { name: 'Previous project' }));
    expect(shown().getAttribute('href')).toBe('/projects/i125?logType=AB');
    // Pending and archived projects are never shown.
    expect(screen.queryByRole('link', { name: /i200/ })).toBeNull();
  });
});

describe('Portfolio with one project chosen (D44)', () => {
  it('shows only that project’s photo across the whole banner, still (no stepping)', async () => {
    resetUrl('projectIds=p1');
    renderPortfolio();
    await loaded();
    const banner = bannerOf(await screen.findByRole('heading', { level: 1, name: 'Project i128' }));
    expect(banner.classList.contains('ui-photo-banner')).toBe(true);
    expect(within(banner).getByText('i128')).toBeTruthy();
    expect(banner.querySelector('.ui-photo-subtitle')?.textContent).toMatch(/^Portfolio · Shop Drawings · /);
    const photos = banner.querySelectorAll('img');
    expect(photos).toHaveLength(1);
    expect(photos[0]?.getAttribute('src')).toBe(image.url);
    expect(photos[0]?.classList.contains('ui-photo-whole')).toBe(true);
    expect(within(banner).queryByRole('button', { name: 'Next project' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Marina Heights/ })).toBeNull();
  });

  it('a chosen project without a photo is the brand surface with its code, not another project’s tile', async () => {
    resetUrl('projectIds=p3');
    renderPortfolio();
    await loaded();
    const banner = bannerOf(await screen.findByRole('heading', { level: 1, name: 'Marina Heights' }));
    expect(within(banner).getByText('i125')).toBeTruthy();
    expect(banner.querySelector('img')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Projects' })).toBeNull();
  });
});
