import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from './toast-provider';
import { useUndoableAction } from './use-undoable-action';

afterEach(() => vi.useRealTimers());

function Harness({ commit }: { commit: () => unknown }) {
  const [disabled, setDisabled] = useState(false);
  const run = useUndoableAction();
  return (
    <>
      <p>{disabled ? 'Disabled' : 'Active'}</p>
      <button
        type="button"
        onClick={() =>
          run({ apply: () => setDisabled(true), rollback: () => setDisabled(false), commit, title: 'User disabled' })
        }
      >
        Disable
      </button>
    </>
  );
}

const renderIt = (commit: () => unknown) =>
  render(
    <ToastProvider>
      <Harness commit={commit} />
    </ToastProvider>,
  );

describe('useUndoableAction', () => {
  it('applies at once and rolls back on Undo without committing', async () => {
    const user = userEvent.setup();
    const commit = vi.fn();
    renderIt(commit);
    await user.click(screen.getByRole('button', { name: 'Disable' }));
    expect(screen.getByText('Disabled')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(commit).not.toHaveBeenCalled();
  });

  it('commits once when the 8 s toast closes', async () => {
    vi.useFakeTimers();
    const commit = vi.fn(() => Promise.resolve());
    renderIt(commit);
    act(() => screen.getByRole('button', { name: 'Disable' }).click());
    act(() => vi.advanceTimersByTime(7900));
    expect(commit).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(200);
      await Promise.resolve();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Disabled')).toBeInTheDocument();
  });

  it('rolls back and says so when the commit fails', async () => {
    const user = userEvent.setup();
    renderIt(() => Promise.reject(new Error('offline')));
    await user.click(screen.getByRole('button', { name: 'Disable' }));
    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(await screen.findByText('Could not save the change')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  it('sends waiting commits when the page is hidden', async () => {
    const user = userEvent.setup();
    const commit = vi.fn();
    renderIt(commit);
    await user.click(screen.getByRole('button', { name: 'Disable' }));
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
      await Promise.resolve();
    });
    expect(commit).toHaveBeenCalledTimes(1);
  });
});
