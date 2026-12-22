import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Drawer } from '../drawer/drawer';
import { Modal } from '../modal/modal';

/** A touch drag of 400 px downwards on the sheet handle (the first child of the panel). */
function swipeDown(dialog: HTMLElement) {
  const handle = dialog.firstElementChild as HTMLElement;
  fireEvent.pointerDown(handle, { pointerType: 'touch', pointerId: 1, clientY: 0 });
  fireEvent.pointerMove(handle, { pointerType: 'touch', pointerId: 1, clientY: 400 });
  fireEvent.pointerUp(handle, { pointerType: 'touch', pointerId: 1, clientY: 400 });
}

describe('A dialog whose request is running (busy)', () => {
  it('cannot be closed by Escape, the scrim or the close button, and says it is busy', async () => {
    const onClose = vi.fn();
    render(
      <Modal open busy title="Delete file" onClose={onClose}>
        body
      </Modal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Delete file' });
    expect(dialog).toHaveAttribute('aria-busy', 'true');
    await userEvent.keyboard('{Escape}');
    await userEvent.pointer({ keys: '[MouseLeft]', target: dialog.parentElement as HTMLElement });
    const close = screen.getByRole('button', { name: 'Close' });
    expect(close).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(close);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes normally again once the request is done', async () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Modal open busy title="Delete file" onClose={onClose}>
        body
      </Modal>,
    );
    rerender(
      <Modal open busy={false} title="Delete file" onClose={onClose}>
        body
      </Modal>,
    );
    expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-busy');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('ignores a swipe on the bottom sheet while busy; the same swipe closes it when idle', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Drawer open busy title="Issue" onClose={onClose}>
        body
      </Drawer>,
    );
    swipeDown(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    rerender(
      <Drawer open title="Issue" onClose={onClose}>
        body
      </Drawer>,
    );
    swipeDown(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
