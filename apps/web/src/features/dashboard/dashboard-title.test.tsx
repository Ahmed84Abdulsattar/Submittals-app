import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KpiSummary, ProjectImage, ProjectList } from '@innovo/contracts';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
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
const pendingProject = { ...project, id: 'p2', code: 'i200', name: 'Project i200', status: 'PENDING' as const, image: null };
const marina = { ...project, id: 'p3', code: 'i125', name: 'Marina Heights', image: null };

function renderPortfolio() {
  const list: ProjectList = { items: [palm, pendingProject, marina].map(summaryOf) };
  return renderScreen(<DashboardPage />, {
    listPortfolioProjects: () => Promise.resolve(list),
    getPortfolioKpis: () => Promise.resolve(report),
  });
}

/** The title block the page's h1 sits in. */
function blockOf(heading: HTMLElement): HTMLElement {
  const block = heading.closest('header');
  if (!block) throw new Error('The h1 is not inside a title block');
  return block;
}

/** The value of a title block cell, by its label. */
const cell = (block: HTMLElement, label: string) => within(block).getByText(label).nextElementSibling?.textContent;

const loaded = () => screen.findByTestId('kpi-approved-count');

describe('Project dashboard title block', () => {
  it('shows the code once, the name as the only h1 and the facts as cells, under the project photo banner', async () => {
    resetUrl('logType=MS');
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([palm]), getKpis: () => Promise.resolve(report) });
    await loaded();
    const block = blockOf(await screen.findByRole('heading', { level: 1, name: 'Project i128' }));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    // The photo is the banner above: the block has the code tag and no thumbnail.
    expect(block.querySelector('[data-shared="project-code"]')?.textContent).toBe('i128');
    expect(within(block).getAllByText('i128')).toHaveLength(1);
    expect(within(block).queryByTestId('title-block-leading')).toBeNull();
    expect(block.querySelector('img')).toBeNull();
    expect(cell(block, 'Client')).toBe('Palm Developments');
    expect(await within(block).findByText('Rev 0 14 · Resub 7')).toBeTruthy();
    expect(cell(block, 'Rejection target')).toBe('10%');
    expect(cell(block, 'Excel saved')).toBe('No file yet');
    expect(within(block).getByTestId('kpi-total-value').textContent).toBe('1,695');
    expect(screen.getByTestId('dashboard-log').textContent).toBe('Materials');
  });

  it('leaves the client out when the file names none', async () => {
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { getKpis: () => Promise.resolve(report) });
    await loaded();
    const block = blockOf(screen.getByRole('heading', { level: 1, name: 'Project i128' }));
    expect(within(block).queryByText('Client')).toBeNull();
  });
});

describe('Project dashboard photo banner', () => {
  const hero = () => document.querySelector<HTMLElement>('[data-hero="i128"]');

  it('shows the project with its banner photo, above the title block and not as a link or a carousel', async () => {
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([palm]), getKpis: () => Promise.resolve(report) });
    await loaded();
    const banner = hero() as HTMLElement;
    expect(banner).toBeTruthy();
    expect(banner.innerHTML).toContain('size=banner');
    // The picture alone: the code and the name are in the title block only.
    expect(banner.textContent).not.toContain('i128');
    expect(screen.getAllByText('Project i128')).toHaveLength(1);
    const block = blockOf(screen.getByRole('heading', { level: 1, name: 'Project i128' }));
    expect(banner.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(banner.querySelector('a')).toBeNull();
    expect(document.querySelector('[data-carousel]')).toBeNull();
  });

  it('is the brand banner for a project without a photo', async () => {
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { getKpis: () => Promise.resolve(report) });
    await loaded();
    expect(hero()).toBeTruthy();
    expect(hero()?.innerHTML).not.toContain('/image?');
  });

  it('holds its height while the project is looked up', async () => {
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { listProjects: () => new Promise<never>(() => undefined) });
    await waitFor(() => expect(document.querySelector('[data-hero-loading]')).toBeTruthy());
    expect(hero()).toBeNull();
  });
});

describe('All projects photo banner', () => {
  const carousel = () => screen.findByRole('region', { name: 'Active projects' });

  it('has one slide per active project the user sees, above the title block', async () => {
    renderPortfolio();
    await loaded();
    const region = await carousel();
    expect(region.matches('[data-carousel]')).toBe(true);
    const names = within(region).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(names).toEqual(expect.arrayContaining(['i128 Project i128', 'i125 Marina Heights']));
    expect(names.some((name) => name?.includes('i200'))).toBe(false);
    expect(region.querySelector('[data-carousel-slide="i128"]')?.innerHTML).toContain('size=banner');
    const block = blockOf(screen.getByRole('heading', { level: 1, name: 'All projects' }));
    expect(region.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('opens the project dashboard of the slide, on the log in view', async () => {
    resetUrl('logType=MS');
    renderPortfolio();
    await loaded();
    const link = within(await carousel()).getByRole('link');
    expect(link.getAttribute('href')).toBe('/projects/i128?logType=MS');
    fireEvent.click(link);
    expect(currentPath()).toBe('/projects/i128');
    expect(currentSearch().get('logType')).toBe('MS');
  });

  it('holds its height while the projects load', async () => {
    renderScreen(<DashboardPage />, { listPortfolioProjects: () => new Promise<never>(() => undefined), getPortfolioKpis: () => Promise.resolve(report) });
    await waitFor(() => expect(document.querySelector('[data-hero-loading]')).toBeTruthy());
    expect(document.querySelector('[data-carousel]')).toBeNull();
  });
});

describe('All projects title block', () => {
  it('counts the active projects only, and names the report month and the log', async () => {
    resetUrl('logType=AB');
    renderPortfolio();
    await loaded();
    const block = blockOf(screen.getByRole('heading', { level: 1, name: 'All projects' }));
    await waitFor(() => expect(cell(block, 'Active projects')).toBe('2'));
    expect(cell(block, 'Report month')).toBe('November 2026');
    expect(within(block).getByTestId('kpi-total').textContent).toBe('1,695 · As Built');
    expect(block.querySelector('img')).toBeNull();
  });
});
