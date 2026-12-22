import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Select } from './select';

const options = [
  { value: 'ARC', label: 'Architecture' },
  { value: 'STR', label: 'Structure' },
];
const many = Array.from({ length: 300 }, (_, i) => ({ value: `s${i}`, label: `Subcontractor ${i}` }));
const field = (name = 'Discipline') => screen.getByRole('combobox', { name });
const names = () => screen.queryAllByRole('option').map((o) => o.textContent);

describe('Select', () => {
  it('opens a list under the field with the empty choice first, and reports the choice', async () => {
    const onValueChange = vi.fn();
    render(<Select label="Discipline" options={options} placeholder="All" value="ARC" onValueChange={onValueChange} />);
    expect(field()).toHaveValue('Architecture');
    expect(names()).toEqual([]);
    await userEvent.click(field());
    expect(names()).toEqual(['All', 'Architecture', 'Structure']);
    await userEvent.click(screen.getByRole('option', { name: 'Structure' }));
    expect(onValueChange).toHaveBeenCalledWith('STR');
    expect(names()).toEqual([]);
  });

  it('is worked with the keyboard: a short list is not typed in, a letter jumps to its option', async () => {
    const onValueChange = vi.fn();
    render(<Select label="Discipline" options={options} placeholder="All" onValueChange={onValueChange} />);
    expect(field()).toHaveAttribute('readonly');
    await userEvent.tab();
    await userEvent.keyboard(' s{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('STR');
    await userEvent.keyboard('{ArrowDown}{Escape}');
    expect(names()).toEqual([]);
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });

  it('a long list is searched by typing and says so', async () => {
    const onValueChange = vi.fn();
    render(<Select label="Discipline" options={many} placeholder="All" onValueChange={onValueChange} />);
    await userEvent.click(field());
    expect(field()).toHaveAttribute('placeholder', 'Type to search');
    await userEvent.type(field(), '299');
    expect(names()).toEqual(['Subcontractor 299']);
    await userEvent.keyboard('{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('s299');
  });

  it('is off and says why when there is nothing to choose', async () => {
    render(<Select label="Discipline" options={[]} placeholder="All" emptyText="None in this log" />);
    expect(field()).toBeDisabled();
    expect(field()).toHaveAttribute('placeholder', 'None in this log');
  });

  it('exposes the error to assistive tech', () => {
    render(<Select label="Discipline" options={options} error="Required" />);
    expect(field()).toBeInvalid();
    expect(field()).toHaveAccessibleDescription('Required');
  });

  it('while its options load, is off, says Loading (not "Nothing to choose") and shows a spinner', () => {
    const { container, rerender } = render(<Select label="Discipline" options={[]} loading />);
    expect(field()).toBeDisabled();
    expect(field()).toHaveAttribute('aria-busy', 'true');
    expect(field()).toHaveAttribute('placeholder', 'Loading');
    expect(container.querySelector('.ui-spinner')).not.toBeNull();
    rerender(<Select label="Discipline" options={[]} />);
    expect(field()).not.toHaveAttribute('aria-busy');
    expect(field()).toHaveAttribute('placeholder', 'Nothing to choose');
    expect(container.querySelector('.ui-spinner')).toBeNull();
  });

  it('keeps showing the chosen option while a refresh of the list loads', () => {
    render(<Select label="Discipline" options={options} value="STR" loading />);
    expect(field()).toHaveValue('Structure');
    expect(field()).toBeDisabled();
  });
});
