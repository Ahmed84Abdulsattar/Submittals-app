import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Tabs } from './tabs';

const items = [
  { id: 'a', label: 'First', panel: <p>Panel A</p> },
  { id: 'b', label: 'Second', panel: <p>Panel B</p> },
  { id: 'c', label: 'Third', disabled: true, panel: <p>Panel C</p> },
  { id: 'd', label: 'Fourth', panel: <p>Panel D</p> },
];

describe('Tabs', () => {
  it('shows only the selected panel and wires aria attributes', () => {
    render(<Tabs label="Demo" items={items} />);
    expect(screen.getByRole('tab', { name: 'First' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel A');
    expect(screen.queryByText('Panel B')).toBeNull();
  });

  it('moves with arrow keys, skips disabled tabs, wraps, and supports Home / End', async () => {
    const onValueChange = vi.fn();
    render(<Tabs label="Demo" items={items} onValueChange={onValueChange} />);
    await userEvent.tab();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Second' })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Fourth' })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'First' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel D');
    await userEvent.keyboard('{Home}');
    expect(onValueChange).toHaveBeenLastCalledWith('a');
  });

  it('uses a roving tabindex', () => {
    render(<Tabs label="Demo" items={items} defaultValue="b" />);
    expect(screen.getByRole('tab', { name: 'Second' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'First' })).toHaveAttribute('tabindex', '-1');
  });
});
