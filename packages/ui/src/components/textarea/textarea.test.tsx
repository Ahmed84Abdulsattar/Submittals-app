import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Textarea } from './textarea';

function Controlled({ maxLength }: { maxLength?: number }) {
  const [value, setValue] = useState('');
  return (
    <Textarea
      label="Reason"
      value={value}
      maxLength={maxLength}
      onChange={(e) => setValue(e.target.value)}
    />
  );
}

describe('Textarea', () => {
  it('is labelled and editable', async () => {
    render(<Controlled />);
    await userEvent.type(screen.getByLabelText('Reason'), 'abc');
    expect(screen.getByLabelText('Reason')).toHaveValue('abc');
  });

  it('links hint and error to the control and flags it invalid', () => {
    render(<Textarea label="Reason" value="" onChange={() => {}} hint="Hint" error="Required" />);
    const area = screen.getByLabelText('Reason');
    expect(area).toHaveAttribute('aria-invalid', 'true');
    expect(area).toHaveAccessibleDescription('Hint Required');
  });

  it('shows a character counter when maxLength is set', async () => {
    render(<Controlled maxLength={10} />);
    expect(screen.getByTestId('textarea-counter')).toHaveTextContent('0 / 10');
    await userEvent.type(screen.getByLabelText('Reason'), 'abcd');
    expect(screen.getByTestId('textarea-counter')).toHaveTextContent('4 / 10');
  });
});
