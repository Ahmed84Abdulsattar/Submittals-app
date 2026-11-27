import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Input } from './input';

describe('Input', () => {
  it('is labelled by its label text', async () => {
    render(<Input label="Reference" />);
    await userEvent.type(screen.getByLabelText('Reference'), 'SD-1');
    expect(screen.getByLabelText('Reference')).toHaveValue('SD-1');
  });

  it('links hint and error to the control and flags it invalid', () => {
    render(<Input label="Reference" hint="Hint text" error="Required" />);
    const input = screen.getByLabelText('Reference');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Hint text Required');
  });

  it('keeps a hidden label available to assistive tech', () => {
    render(<Input label="Search" hideLabel />);
    expect(screen.getByRole('textbox', { name: 'Search' })).toBeInTheDocument();
  });
});
