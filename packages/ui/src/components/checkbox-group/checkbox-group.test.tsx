import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CheckboxGroup } from './checkbox-group';

const options = [
  { value: 'B1', label: 'Building 1' },
  { value: 'B2', label: 'Building 2' },
  { value: 'B3', label: 'Building 3' },
];

describe('CheckboxGroup', () => {
  it('is a named group and reports the next selection in option order', async () => {
    const onChange = vi.fn();
    render(
      <CheckboxGroup legend="Buildings" options={options} value={['B3']} onChange={onChange} />,
    );
    expect(screen.getByRole('group', { name: 'Buildings' })).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Building 1'));
    expect(onChange).toHaveBeenCalledWith(['B1', 'B3']);
  });

  it('allows clearing to an empty selection with the keyboard', async () => {
    const onChange = vi.fn();
    render(
      <CheckboxGroup legend="Buildings" options={options} value={['B2']} onChange={onChange} />,
    );
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.keyboard(' ');
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('exposes hint and error to assistive tech', () => {
    render(
      <CheckboxGroup
        legend="Buildings"
        options={options}
        value={[]}
        onChange={() => undefined}
        hint="Pick"
        error="Required"
      />,
    );
    expect(screen.getByRole('group', { name: 'Buildings' })).toHaveAccessibleDescription(
      'Pick Required',
    );
  });
});
