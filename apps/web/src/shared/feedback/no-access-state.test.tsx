import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NoAccessState } from './no-access-state';

afterEach(cleanup);

describe('NoAccessState', () => {
  it('says what is not allowed, in one line, with the way back to the dashboard', () => {
    render(<NoAccessState title="Only administrators manage users" description="Ask an administrator to add you." />);
    const state = screen.getByRole('alert');
    expect(within(state).getByRole('heading', { name: 'Only administrators manage users' })).toBeTruthy();
    expect(within(state).getByText('Ask an administrator to add you.')).toBeTruthy();
    expect(within(state).getByRole('link', { name: 'Go to the dashboard' }).getAttribute('href')).toBe('/');
  });

  it('shows no rings graphic', () => {
    const { container } = render(<NoAccessState title="No" description="No." />);
    expect(container.querySelector('svg')).toBeNull();
  });
});
