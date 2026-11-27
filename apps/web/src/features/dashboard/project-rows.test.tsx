import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigationMock } from '@/shared/filters/test-navigation';
import { emptyKpis, kpis } from '@/shared/project/test-utils';
import { ProjectRows } from './components/project-rows';

vi.mock('next/navigation', () => navigationMock('/'));
afterEach(cleanup);

describe('Projects table (audit A14)', () => {
  it('names a project without rows once, in one muted line under the table, not as a row of "0 of 0"', () => {
    render(
      <ProjectRows
        logType="SD"
        projects={[]}
        rows={[
          { projectId: 'p1', code: 'i128', name: 'Tower Residences', tiles: kpis.tiles },
          { projectId: 'p2', code: 'i121', name: 'Palm Court', tiles: emptyKpis.tiles },
        ]}
      />,
    );
    const table = screen.getByRole('table', { name: 'Projects' });
    expect(within(table).queryByText('Palm Court')).toBeNull();
    expect(within(table).getAllByText('Tower Residences').length).toBeGreaterThan(0);
    const line = screen.getByTestId('projects-no-rows');
    expect(line.textContent).toBe('No submittals in this log: Palm Court');
    expect(line.className).toContain('text-fg-muted');
    expect(within(line).getByRole('link', { name: /Palm Court/ }).getAttribute('href')).toContain('i121');
  });
});
