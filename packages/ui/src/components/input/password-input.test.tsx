import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PasswordInput } from './password-input';

const eye = () => screen.getByRole('button', { name: /password$/ });

describe('PasswordInput (D61b)', () => {
  it('centres the eye button without a translate, which reduced motion clears on pressable controls', () => {
    render(<PasswordInput label="Password" />);
    expect(eye()).toHaveClass('ui-press', 'inset-y-0', 'my-auto');
    expect(eye().className).not.toMatch(/translate/);
  });

  it('keeps the label as the field name and starts hidden', () => {
    render(<PasswordInput label="Password" autoComplete="current-password" />);
    const input = screen.getByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'current-password');
    expect(eye()).toHaveAccessibleName('Show password');
    expect(eye()).toHaveAttribute('aria-pressed', 'false');
    expect(eye()).toHaveAttribute('type', 'button');
    expect(eye().closest('label')).toBeNull();
  });

  it('shows and hides the password, and the pointer leaves focus and caret in the field', async () => {
    const user = userEvent.setup();
    render(<PasswordInput label="Password" />);
    const input = screen.getByLabelText<HTMLInputElement>('Password');
    await user.type(input, 'secret');
    input.setSelectionRange(2, 2);
    await user.click(eye());
    expect(input).toHaveAttribute('type', 'text');
    expect(eye()).toHaveAccessibleName('Hide password');
    expect(eye()).toHaveAttribute('aria-pressed', 'true');
    expect(input).toHaveFocus();
    expect(input.selectionStart).toBe(2);
    await user.click(eye());
    expect(input).toHaveAttribute('type', 'password');
  });

  it('works with the keyboard', async () => {
    const user = userEvent.setup();
    render(<PasswordInput label="Password" />);
    await user.tab();
    await user.tab();
    expect(eye()).toHaveFocus();
    await user.keyboard(' ');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
  });

  it('never submits the form, and is hidden again after a submit', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <PasswordInput label="New password" autoComplete="new-password" />
        <button type="submit">Save</button>
      </form>,
    );
    await user.click(eye());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'text');
    fireEvent.submit(screen.getByRole('button', { name: 'Save' }).closest('form') as HTMLFormElement);
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'password');
    expect(eye()).toHaveAttribute('aria-pressed', 'false');
  });
});
