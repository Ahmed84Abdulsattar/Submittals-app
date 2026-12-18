import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Combobox } from './combobox';
import { rankOptions, type ComboboxOption } from './rank-options';

const projects: ComboboxOption[] = [
  { value: '', label: 'All projects' },
  { value: 'p1', hint: 'i120', label: 'The St. Regis Residences' },
  { value: 'p2', hint: 'i128', label: 'The New Dubai Police Academy' },
  { value: 'p3', hint: 'i134', label: 'PTB Modifications' },
];

function Harness({ onChange = vi.fn() }: { onChange?: (v: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <Combobox
      label="Project"
      options={projects}
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
    />
  );
}

describe('rankOptions', () => {
  it('puts a code or name that starts with the query first, then word starts, then contains', () => {
    expect(rankOptions(projects, 'i12').map((o) => o.value)).toEqual(['p1', 'p2']);
    expect(rankOptions(projects, 'police').map((o) => o.value)).toEqual(['p2']);
    expect(rankOptions(projects, 'regis').map((o) => o.value)).toEqual(['p1']);
    expect(rankOptions(projects, 'ODIF').map((o) => o.value)).toEqual(['p3']);
    expect(rankOptions(projects, '  ')).toHaveLength(4);
  });
});

describe('Combobox', () => {
  it('filters by what is typed and chooses with Enter', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const box = screen.getByRole('combobox', { name: 'Project' });
    await userEvent.type(box, 'i134');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['i134 PTB Modifications']);
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('p3');
    expect(box).toHaveValue('i134 · PTB Modifications');
    expect(box).toHaveAttribute('aria-expanded', 'false');
  });

  it('moves with the arrows, chooses with a click, and Escape leaves the choice unchanged', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const box = screen.getByRole('combobox', { name: 'Project' });
    await userEvent.click(box);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[2]?.id);
    await userEvent.keyboard('{Escape}');
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(box);
    await userEvent.click(screen.getByRole('option', { name: /Police/ }));
    expect(onChange).toHaveBeenCalledWith('p2');
  });

  it('says when nothing matches', async () => {
    render(<Harness />);
    await userEvent.type(screen.getByRole('combobox', { name: 'Project' }), 'zzz');
    expect(screen.getByText('No match')).toBeTruthy();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });
});

describe('a list of thousands', () => {
  const many: ComboboxOption[] = Array.from({ length: 3000 }, (_, i) => ({ value: `s${i}`, label: `Firm ${i}` }));
  const texts = () => screen.getAllByRole('option').map((o) => o.textContent);

  it('draws the first hundred, says how to find the rest, and keeps the chosen one in the list', async () => {
    const onChange = vi.fn();
    render(<Combobox label="Subcontractor" options={many} value="s2500" onChange={onChange} />);
    const box = screen.getByRole('combobox', { name: 'Subcontractor' });
    await userEvent.click(box);
    expect(texts()).toHaveLength(101);
    expect(texts().slice(-2)).toEqual(['Firm 99', 'Firm 2500']);
    const chosen = screen.getByRole('option', { name: 'Firm 2500' });
    // It opens on the choice, with its real place in the whole list.
    expect(box.getAttribute('aria-activedescendant')).toBe(chosen.id);
    expect(chosen).toHaveAttribute('aria-posinset', '2501');
    expect(chosen).toHaveAttribute('aria-setsize', '3000');
    expect(screen.getByText('3000 results. Type to narrow the list')).toBeInTheDocument();
    expect(screen.getByText('Type to narrow the list')).toHaveAttribute('aria-hidden', 'true');
    // The keyboard stops on the last option, not on the line under it.
    await userEvent.keyboard('{PageDown}{ArrowDown}');
    expect(box.getAttribute('aria-activedescendant')).toBe(chosen.id);
  });

  it('finds an option that was not drawn, and leaves the line out once everything fits', async () => {
    const onChange = vi.fn();
    render(<Combobox label="Subcontractor" options={many} value="" onChange={onChange} />);
    await userEvent.type(screen.getByRole('combobox', { name: 'Subcontractor' }), 'firm 2999');
    expect(texts()).toEqual(['Firm 2999']);
    expect(screen.getByRole('option')).not.toHaveAttribute('aria-setsize');
    expect(screen.queryByText(/narrow the list/)).toBeNull();
    expect(screen.getByText('1 result')).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('s2999');
  });
});
