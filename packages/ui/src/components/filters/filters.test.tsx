import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FilterBar, FilterRow } from './filter-bar';
import { FilterChips } from './filter-parts';

const chips = [
  { id: 'discipline', label: 'Discipline', value: 'Architecture' },
  { id: 'status', label: 'Status', value: 'A, B' },
];

describe('FilterBar', () => {
  it('shows the primary controls and "Filters (n)" with the active count', () => {
    render(
      <FilterBar primary={<button type="button">Project</button>} panel={<p>More</p>} count={3} />,
    );
    expect(screen.getByRole('button', { name: 'Project' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Filters \(3\)/ })).toBeInTheDocument();
  });

  it('shows plain "Filters" when none are active and opens an inline panel (no modal)', async () => {
    render(
      <FilterBar
        primary={null}
        panel={
          <label>
            Discipline
            <input />
          </label>
        }
      />,
    );
    const toggle = screen.getByRole('button', { name: 'Filters' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Discipline')).not.toBeVisible();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Discipline')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(panel).not.toBeNull();
  });

  it('can be controlled and reports changes', async () => {
    const onOpenChange = vi.fn();
    render(
      <FilterBar primary={null} panel={<p>Panel</p>} open={false} onOpenChange={onOpenChange} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it('sticks under the page header with a blurred backdrop, unless turned off', () => {
    const { rerender } = render(<FilterBar primary={null} />);
    expect(screen.getByRole('group', { name: 'Filters' })).toHaveClass('sticky', 'glass-sticky');
    rerender(<FilterBar primary={null} sticky={false} />);
    expect(screen.getByRole('group', { name: 'Filters' })).not.toHaveClass('sticky');
  });
});

describe('FilterChips', () => {
  it('renders nothing without active filters', () => {
    const { container } = render(
      <FilterChips chips={[]} onRemove={() => undefined} onClearAll={() => undefined} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('marks each chip for the shared FLIP hook, so the chips that stay slide when one is removed', () => {
    render(<FilterChips chips={chips} onRemove={() => undefined} onClearAll={() => undefined} />);
    const items = within(screen.getByRole('list', { name: 'Active filters' })).getAllByRole('listitem');
    expect(items.map((li) => li.getAttribute('data-flip-key'))).toEqual(['discipline', 'status', null]);
  });

  it('removes one filter or clears all, each with a descriptive accessible name', async () => {
    const onRemove = vi.fn();
    const onClearAll = vi.fn();
    render(<FilterChips chips={chips} onRemove={onRemove} onClearAll={onClearAll} />);
    const list = screen.getByRole('list', { name: 'Active filters' });
    await userEvent.click(
      within(list).getByRole('button', { name: 'Remove filter Discipline: Architecture' }),
    );
    expect(onRemove).toHaveBeenCalledWith('discipline');
    await userEvent.click(within(list).getByRole('button', { name: 'Clear all' }));
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });

  it('works with the keyboard', async () => {
    const onRemove = vi.fn();
    render(<FilterChips chips={chips} onRemove={onRemove} onClearAll={() => undefined} />);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(onRemove).toHaveBeenCalledWith('discipline');
  });
});

describe('FilterBar with chips', () => {
  function Demo() {
    const [list, setList] = useState(chips);
    return (
      <FilterBar
        primary={null}
        panel={<p>x</p>}
        count={list.length}
        chips={list}
        onRemoveChip={(id) => setList((l) => l.filter((c) => c.id !== id))}
        onClearAll={() => setList([])}
      />
    );
  }

  it('updates the count and the chips together', async () => {
    render(<Demo />);
    expect(screen.getByRole('button', { name: /Filters \(2\)/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove filter Status: A, B' }));
    expect(screen.getByRole('button', { name: /Filters \(1\)/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.queryByRole('list', { name: 'Active filters' })).toBeNull();
  });
});

describe('FilterBar trailing group', () => {
  it('puts trailing extras and the Filters toggle in one end group, never absolutely positioned', () => {
    render(
      <FilterBar
        primary={<button type="button">Project</button>}
        trailing={<span>Key</span>}
        panel={<p>More</p>}
      />,
    );
    const end = screen.getByText('Key').closest('[data-filter-end]') as HTMLElement;
    expect(end).toContainElement(screen.getByRole('button', { name: 'Filters' }));
    expect(end).not.toContainElement(screen.getByRole('button', { name: 'Project' }));
    expect(end.className).toMatch(/shrink-0/);
    expect(end.className).toMatch(/flex-wrap/);
    expect(end.className).not.toMatch(/absolute/);
    expect(end.parentElement?.className).toMatch(/flex-wrap/);
  });

  it('ends the row with the page actions, after the Filters toggle (the same order on every page)', () => {
    render(<FilterBar primary={null} trailing={<span>Clear</span>} actions={<button type="button">List</button>} panel={<p>More</p>} />);
    const end = screen.getByText('Clear').closest('[data-filter-end]') as HTMLElement;
    expect(within(end).getAllByRole('button').map((b) => b.textContent)).toEqual(['Filters', 'List']);
  });
});

describe('FilterRow without an end group', () => {
  it('renders no empty end element (it would take a gap, and a line of its own on a phone)', () => {
    const { container } = render(
      <FilterRow>
        <button type="button">Project</button>
      </FilterRow>,
    );
    expect(container.querySelector('[data-filter-end]')).toBeNull();
  });

  it('keeps the end group when one is given', () => {
    const { container } = render(<FilterRow trailing={<button type="button">Export</button>}>{null}</FilterRow>);
    expect(container.querySelector('[data-filter-end]')?.textContent).toBe('Export');
  });
});
