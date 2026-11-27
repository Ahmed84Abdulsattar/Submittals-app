import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Select } from './select';

const options = [
  { value: 'ARC', label: 'Architecture' },
  { value: 'STR', label: 'Structure' },
];

describe('Select', () => {
  it('lists options with an optional empty choice and reports changes', async () => {
    const onChange = vi.fn();
    render(<Select label="Discipline" options={options} placeholder="All" onChange={onChange} />);
    expect(screen.getAllByRole('option')).toHaveLength(3);
    await userEvent.selectOptions(screen.getByLabelText('Discipline'), 'STR');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Discipline')).toHaveValue('STR');
  });

  it('exposes the error to assistive tech', () => {
    render(<Select label="Discipline" options={options} error="Required" />);
    expect(screen.getByLabelText('Discipline')).toBeInvalid();
    expect(screen.getByLabelText('Discipline')).toHaveAccessibleDescription('Required');
  });
});
