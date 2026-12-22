import type { ProjectSummary } from '@innovo/contracts';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type ApiClient } from '../api';
import { currentPath, currentSearch, navigationMock, resetUrl } from '../filters/test-navigation';
import { replaceUrl } from '../navigation';
import { ProjectLinkNotice } from './project-link-notice';

let pathname = '/progress';
vi.mock('next/navigation', () => ({ ...navigationMock('/'), usePathname: () => pathname }));

const project = (id: string, code: string, name: string) => ({ id, code, name, logTypes: ['SD'], status: 'ACTIVE' }) as unknown as ProjectSummary;
const PROJECTS = [project('p1', 'i120', 'Harbour'), project('p2', 'i128', 'Marina Heights')];
const listProjects = vi.fn(() => Promise.resolve({ items: PROJECTS }));

function open(path: string, query: string) {
  pathname = path;
  resetUrl(query);
  return render(
    <ApiProvider client={{ listProjects } as unknown as ApiClient}>
      <ProjectLinkNotice />
    </ApiProvider>,
  );
}

const notice = () => screen.getByRole('status').textContent;

beforeEach(() => listProjects.mockClear());
afterEach(() => {
  cleanup();
  resetUrl();
  window.sessionStorage.clear();
});

describe('ProjectLinkNotice', () => {
  it('asks for a project on a one-project page, never opening the remembered one instead, without naming the link\'s', async () => {
    window.sessionStorage.setItem('innovo.project', 'p2');
    open('/progress', 'project=secret-tower&month=2026-09');
    await waitFor(() => expect(currentSearch().toString()).toBe(''));
    expect(notice()).toBe(
      'This link is for a project you do not have access to, or that no longer exists. Choose a project in the bar at the top of the page.',
    );
  });

  it('goes with the next choice and does not come back', async () => {
    open('/progress', 'project=secret');
    await waitFor(() => expect(currentSearch().toString()).toBe(''));
    expect(notice()).not.toBe('');
    act(() => replaceUrl('/progress?project=p2'));
    expect(notice()).toBe('');
    act(() => replaceUrl('/progress?project=p1'));
    expect(notice()).toBe('');
  });

  it('says that every project is shown on a page that can', async () => {
    open('/look-ahead', 'projectIds=secret&logType=MS');
    await waitFor(() => expect(currentSearch().toString()).toBe('logType=MS'));
    expect(notice()).toMatch(/Showing all projects instead\.$/);
  });

  it('sends a dashboard link that names a project (old `projectIds` too) to that project\'s own dashboard', async () => {
    open('/', 'projectIds=p2&logType=MS');
    await waitFor(() => expect(currentPath()).toBe('/projects/i128'));
    expect(currentSearch().toString()).toBe('logType=MS');
    cleanup();
    open('/', 'project=I120');
    await waitFor(() => expect(currentPath()).toBe('/projects/i120'));
  });

  it('writes an old link\'s `projectIds` as `project` on a report page', async () => {
    open('/subcontractors', 'projectIds=p1&discipline=ARC');
    await waitFor(() => expect(currentSearch().toString()).toBe('discipline=ARC&project=p1'));
    expect(notice()).toBe('');
  });

  it('accepts a project code and remembers the project for the tab, without a notice', async () => {
    open('/packages', 'project=I128');
    await waitFor(() => expect(currentSearch().toString()).toBe('project=p2'));
    expect(notice()).toBe('');
    expect(window.sessionStorage.getItem('innovo.project')).toBe('p2');
  });

  it('asks nothing and writes no URL when another project is chosen', async () => {
    open('/progress', 'project=p1');
    await waitFor(() => expect(window.sessionStorage.getItem('innovo.project')).toBe('p1'));
    const replace = vi.spyOn(window.history, 'replaceState');
    act(() => replaceUrl('/progress?project=p2'));
    await waitFor(() => expect(window.sessionStorage.getItem('innovo.project')).toBe('p2'));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(listProjects).toHaveBeenCalledTimes(1);
    replace.mockRestore();
  });
});
