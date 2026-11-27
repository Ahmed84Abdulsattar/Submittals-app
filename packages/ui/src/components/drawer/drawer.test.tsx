import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from '../modal/modal';
import { Drawer } from './drawer';

describe('Drawer', () => {
  it('is a modal dialog docked to the inline end when open', () => {
    render(
      <Drawer open title="I128-SD-014" onClose={() => undefined}>
        Details
      </Drawer>,
    );
    const dialog = screen.getByRole('dialog', { name: 'I128-SD-014' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.className).toContain('rounded-s-xl');
    expect(dialog.parentElement?.className).toContain('justify-end');
  });

  it('closes on Escape and from the close button', async () => {
    const onClose = vi.fn();
    render(
      <Drawer open title="Details" onClose={onClose}>
        Body
      </Drawer>,
    );
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('nested Modal: Escape closes only the modal, focus returns to the drawer, then the drawer closes', async () => {
    const onCloseDrawer = vi.fn();
    function Harness() {
      const [modal, setModal] = useState(false);
      return (
        <Drawer open title="Drawer" onClose={onCloseDrawer}>
          <button type="button" onClick={() => setModal(true)}>
            Add revision
          </button>
          <Modal open={modal} title="Revision" onClose={() => setModal(false)}>
            Form
          </Modal>
        </Drawer>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Add revision' });
    await userEvent.click(opener);
    expect(screen.getByRole('dialog', { name: 'Revision' })).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Revision' })).toBeNull();
    expect(onCloseDrawer).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Drawer' }).contains(document.activeElement)).toBe(
      true,
    );

    await userEvent.keyboard('{Escape}');
    expect(onCloseDrawer).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when closed', () => {
    render(
      <Drawer open={false} title="Details" onClose={() => undefined}>
        Body
      </Drawer>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('locks page scroll while open and restores it', () => {
    const { rerender } = render(
      <Drawer open title="Details" onClose={() => undefined}>
        Body
      </Drawer>,
    );
    expect(document.body.style.overflow).toBe('hidden');
    rerender(
      <Drawer open={false} title="Details" onClose={() => undefined}>
        Body
      </Drawer>,
    );
    expect(document.body.style.overflow).toBe('');
  });
});
