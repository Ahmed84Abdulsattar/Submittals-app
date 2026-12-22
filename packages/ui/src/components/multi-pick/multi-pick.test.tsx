import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MultiPick, type MultiPickOption, type MultiPickProps } from './multi-pick';

const options: MultiPickOption[] = [
  { value: 'p1', hint: 'i120', label: 'The St. Regis Residences' },
  { value: 'p2', hint: 'i128', label: 'Police Academy' },
  { value: 'p3', hint: 'i134', label: 'PTB Modifications', chip: 'PTB' },
];

function Harness({ start = [], onChange = vi.fn(), ...rest }: { start?: string[] } & Partial<MultiPickProps>) {
  const [value, setValue] = useState<readonly string[]>(start);
  return (
    <MultiPick
      label="Projects"
      options={options}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      {...rest}
    />
  );
}

const field = () => screen.getByRole('combobox', { name: 'Projects' });
const chips = () => within(screen.getByRole('list', { name: 'Projects: chosen' })).getAllByRole('listitem').map((c) => c.textContent);

describe('MultiPick', () => {
  it('adds several one after the other: the list stays open without what is chosen', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    expect(screen.getByText('None chosen')).toBeInTheDocument();
    await userEvent.type(field(), 'ptb');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    await userEvent.keyboard('{Enter}');
    expect(field()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('option').map((o) => o.getAttribute('data-value'))).toEqual(['p1', 'p2']);
    expect(field()).toHaveAttribute('placeholder', '1 chosen, type to add more');
    await userEvent.click(screen.getByRole('option', { name: /Police/ }));
    // The order of the list, not of the clicks.
    expect(onChange).toHaveBeenLastCalledWith(['p2', 'p3']);
    expect(chips()).toEqual(['i128 · Police Academy', 'PTB']);
    expect(screen.getByText('i128 · Police Academy added, 2 chosen')).toBeInTheDocument();
  });

  it('keeps the highlight in the list after the last option is chosen, and says when all are chosen', async () => {
    render(<Harness />);
    await userEvent.click(field());
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}{Enter}{Enter}');
    expect(chips()).toHaveLength(3);
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('Everything is chosen')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(field()).toHaveAttribute('aria-expanded', 'false');
  });

  it('removes a chip and moves the keyboard to the next one, then to the field', async () => {
    const onChange = vi.fn();
    render(<Harness start={['p1', 'p3']} onChange={onChange} />);
    screen.getByRole('button', { name: 'Remove i120 · The St. Regis Residences' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(['p3']);
    expect(screen.getByRole('button', { name: 'Remove i134 · PTB Modifications' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(field()).toHaveFocus();
  });

  it('keeps a chosen value that the list does not offer', async () => {
    const onChange = vi.fn();
    render(<Harness start={['archived', 'p2']} onChange={onChange} />);
    expect(chips()).toEqual(['i128 · Police Academy']);
    await userEvent.click(screen.getByRole('button', { name: /^Remove i128/ }));
    expect(onChange).toHaveBeenLastCalledWith(['archived']);
  });

  it('only shows the choice when it is off', () => {
    render(<Harness start={['p1']} disabled placeholder="Add a project" />);
    expect(field()).toBeDisabled();
    expect(field()).not.toHaveAttribute('placeholder');
    expect(chips()).toEqual(['i120 · The St. Regis Residences']);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is off while there is nothing to choose from', () => {
    render(<Harness options={[]} />);
    expect(field()).toBeDisabled();
    expect(screen.getByText('None chosen')).toBeInTheDocument();
  });

  it('ties the hint and the error to the field', () => {
    render(<Harness hint="Everyone still sees it." error="Choose a project" />);
    expect(field()).toHaveAccessibleDescription('Everyone still sees it. Choose a project');
    expect(field()).toHaveAttribute('aria-invalid', 'true');
  });

  it('while its options load, is off with a spinner and its chips cannot be removed', () => {
    const { container } = render(<Harness start={['p1']} loading />);
    expect(field()).toBeDisabled();
    expect(field()).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelector('.ui-spinner')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
  });
});
