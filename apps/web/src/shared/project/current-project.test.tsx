import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCurrentProject } from './current-project';
import { project, projectMethods, renderWithProject } from './test-utils';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

function Probe() {
  const { projectId, isLoading, error } = useCurrentProject();
  return <p>{error ? `error: ${error.message}` : isLoading ? 'loading' : `project: ${projectId}`}</p>;
}

const second = { ...project, id: 'p2', name: 'Second' };
const twoProjects = projectMethods([project, second]);

afterEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('CurrentProjectProvider', () => {
  it('uses the first project by default', async () => {
    renderWithProject(<Probe />, twoProjects);
    expect(await screen.findByText('project: p1')).toBeTruthy();
  });

  it('uses the project named by ?project=', async () => {
    window.history.replaceState(null, '', '/?project=p2');
    renderWithProject(<Probe />, twoProjects);
    expect(await screen.findByText('project: p2')).toBeTruthy();
  });

  it('falls back to the first project for an unknown project id', async () => {
    window.history.replaceState(null, '', '/?project=nope');
    renderWithProject(<Probe />, twoProjects);
    expect(await screen.findByText('project: p1')).toBeTruthy();
  });
});
