import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ControlRow } from './control-row';
import { renderScreen } from './test-utils';

afterEach(cleanup);

const project = { value: 'p1', options: [{ value: 'p1', label: 'i125 · Marina Heights' }], onChange: () => undefined };

describe('ControlRow (the one control row of Progress, Packages and Updates)', () => {
  it('shows Project, then the labelled Log switch, then the page controls, then the end group', () => {
    const onChange = vi.fn();
    renderScreen(
      <ControlRow label="Packages controls" project={project} log={{ value: 'SD', options: ['SD', 'MS'], onChange }} end={<button type="button">Export</button>}>
        <button type="button">Period</button>
      </ControlRow>,
      {},
    );
    const row = screen.getByRole('region', { name: 'Packages controls' });
    const log = screen.getByRole('radiogroup', { name: 'Log' });
    expect(log.dataset.fit).toBe('content');
    expect(row.textContent?.indexOf('Project')).toBeLessThan(row.textContent?.indexOf('Log') ?? -1);
    expect(row.textContent?.indexOf('Materials')).toBeLessThan(row.textContent?.indexOf('Period') ?? -1);
    expect(row.querySelector('[data-filter-end]')?.textContent).toBe('Export');
    fireEvent.click(screen.getByRole('radio', { name: 'Materials' }));
    expect(onChange).toHaveBeenCalledWith('MS');
  });

  it('states a single log as text on the same lines (nothing to switch) and has no empty end group', () => {
    renderScreen(<ControlRow label="Progress controls" project={project} log={{ value: 'SD', options: ['SD'], onChange: () => undefined }} />, {});
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByRole('group', { name: 'Log' }).textContent).toContain('Shop Drawings');
    expect(document.querySelector('[data-filter-end]')).toBeNull();
  });
});
