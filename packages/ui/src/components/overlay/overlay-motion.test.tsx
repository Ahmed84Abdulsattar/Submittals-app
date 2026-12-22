import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Drawer } from '../drawer/drawer';
import { Modal } from '../modal/modal';
import { ToastProvider, useToast } from '../toast/toast-provider';
import type { ToastOptions } from '../toast/toast-item';

const css = readFileSync(resolve(__dirname, '../../overlay.css'), 'utf8');

function stubMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function ModalHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Upload Excel
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Upload">
        body
      </Modal>
    </>
  );
}

describe('Dialog physics (section 14.4.7)', () => {
  it('fades the scrim on its own layer, so the panel never inherits its opacity (bleed-through fix)', async () => {
    render(<ModalHarness />);
    await userEvent.click(screen.getByRole('button', { name: 'Upload Excel' }));
    const dialog = screen.getByRole('dialog');
    const backdrop = dialog.parentElement as HTMLElement;
    expect(backdrop.style.animation).toBe('');
    expect(backdrop.querySelector(':scope > .ui-scrim')).not.toBeNull();
    expect(dialog).toHaveClass('ui-dialog-in');
    expect(css).toMatch(/\.ui-dialog-in\s*\{[^}]*ui-fade-in 120ms[^}]*ui-dialog-scale 240ms/s);
  });

  it('grows out of the trigger: --ui-origin is the trigger centre relative to the panel', async () => {
    render(<ModalHarness />);
    const trigger = screen.getByRole('button', { name: 'Upload Excel' });
    trigger.getBoundingClientRect = () => DOMRect.fromRect({ x: 100, y: 40, width: 120, height: 40 });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog').style.getPropertyValue('--ui-origin')).toBe('160px 60px');
  });

  it('plays the exit before unmounting when motion is allowed, and unmounts at once without it', () => {
    stubMotion(false);
    vi.useFakeTimers();
    const { rerender } = render(<Modal open onClose={() => undefined} title="T" />);
    rerender(<Modal open={false} onClose={() => undefined} title="T" />);
    expect(screen.getByRole('dialog')).toHaveAttribute('data-leaving', 'true');
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('docks drawers as a bottom sheet with a drag handle under 768 px', () => {
    render(<Drawer open onClose={() => undefined} title="ARC-0023" />);
    expect(screen.getByRole('dialog')).toHaveClass('ui-drawer-in', 'ui-sheet');
    expect(css).toMatch(/@media \(max-width: 767\.98px\)\s*\{\s*\.ui-sheet/);
    expect(css).toMatch(/\.ui-drawer-in\s*\{\s*animation: ui-drawer-in 380ms var\(--ease-drawer\)/);
  });

  it('keeps only fades of at most 150 ms with reduced motion', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/ui-fade-in 150ms/);
    expect(reduced).toMatch(/translate: none;\s*scale: none;/);
  });
});

function Shower({ options }: { options: ToastOptions }) {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast.show(options)}>
      Show
    </button>
  );
}

const renderToast = (options: ToastOptions) =>
  render(
    <ToastProvider>
      <Shower options={options} />
    </ToastProvider>,
  );

describe('Toast physics (section 14.4.7)', () => {
  it('runs Undo and reports why it closed (deferred commit)', async () => {
    const onUndo = vi.fn();
    const onClose = vi.fn();
    renderToast({ title: 'Accepted MAR!34', action: { label: 'Undo', onClick: onUndo }, onClose });
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledWith('action');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('gives undo toasts 8 s and shows the timer as a hairline', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    renderToast({ title: 'Removed', action: { label: 'Undo', onClick: () => undefined }, onClose });
    act(() => screen.getByRole('button', { name: 'Show' }).click());
    expect(document.querySelector('.ui-toast-timer')).toHaveStyle({ animationDuration: '8000ms' });
    act(() => vi.advanceTimersByTime(7000));
    expect(onClose).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1100));
    expect(onClose).toHaveBeenCalledWith('timeout');
  });

  it('pauses every timer while the stack is hovered', () => {
    vi.useFakeTimers();
    renderToast({ title: 'Saved', duration: 1000 });
    act(() => screen.getByRole('button', { name: 'Show' }).click());
    fireEvent.pointerEnter(screen.getByRole('region', { name: 'Notifications' }));
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole('status')).toBeInTheDocument();
    fireEvent.pointerLeave(screen.getByRole('region', { name: 'Notifications' }));
    act(() => vi.advanceTimersByTime(1100));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keeps a stack of at most 3: a fourth closes the oldest, which still reports its close', async () => {
    const first = vi.fn();
    let n = 0;
    function Many() {
      const toast = useToast();
      const next = () => {
        n += 1;
        toast.show({ title: `T${n}`, onClose: n === 1 ? first : undefined });
      };
      return (
        <button type="button" onClick={next}>
          Show
        </button>
      );
    }
    render(
      <ToastProvider>
        <Many />
      </ToastProvider>,
    );
    for (let i = 0; i < 4; i += 1) await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getAllByRole('status')).toHaveLength(3);
    expect(screen.queryByText('T1')).toBeNull();
    expect(first).toHaveBeenCalledWith('timeout');
  });
});
