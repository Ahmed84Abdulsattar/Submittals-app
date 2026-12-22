import { cleanup, screen, waitFor, within } from '@testing-library/react';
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
  it('shows the code, the name as h1 and the facts as cells, with a small thumbnail instead of a photo banner', async () => {
    resetUrl('logType=MS');
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([palm]), getKpis: () => Promise.resolve(report) });
    await loaded();
    const block = blockOf(await screen.findByRole('heading', { level: 1, name: 'Project i128' }));
    // The code over the title, and the thumbnail at the start of the block.
    const leading = within(block).getByTestId('title-block-leading');
    expect(within(block).getAllByText('i128').some((el) => !leading.contains(el))).toBe(true);
    expect(leading.querySelector('img')?.getAttribute('src')).toBe(image.thumbUrl);
    expect(cell(block, 'Client')).toBe('Palm Developments');
    expect(await within(block).findByText('Rev 0 14 · Resub 7')).toBeTruthy();
    expect(cell(block, 'Rejection target')).toBe('10%');
    expect(cell(block, 'Excel saved')).toBe('No file yet');
    expect(within(block).getByTestId('kpi-total-value').textContent).toBe('1,695');
    expect(screen.getByTestId('dashboard-log').textContent).toBe('Materials');
    // The thumbnail (the small rendition), never the banner photo; no carousel controls.
    const photo = document.querySelector('img');
    expect(photo?.getAttribute('src')).toBe(image.thumbUrl);
    expect(document.querySelector('.ui-photo-banner')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next project' })).toBeNull();
  });

  it('leaves the client out when the file names none, and shows the code tile without a photo', async () => {
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { getKpis: () => Promise.resolve(report) });
    await loaded();
    const block = blockOf(screen.getByRole('heading', { level: 1, name: 'Project i128' }));
    expect(within(block).queryByText('Client')).toBeNull();
    expect(document.querySelector('img')).toBeNull();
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
