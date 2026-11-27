import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CountHelp } from './count-help';

afterEach(cleanup);

function renderInBand(onOpen?: () => void) {
  render(
    <section data-testid="band" className="relative overflow-hidden">
      <div className="relative opacity-72">
        <CountHelp label="Overdue" help="Submitted, not returned, past the review days." onOpen={onOpen} />
      </div>
      <button type="button" className="relative z-10">
        C D
      </button>
    </section>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'How is Overdue counted?' }));
  return screen.getByRole('dialog', { name: 'How is this counted?' });
}

describe('CountHelp', () => {
  it('opens on the overlay layer, outside the band, so the status letters cannot draw over it', () => {
    const dialog = renderInBand();
    expect(screen.getByTestId('band').contains(dialog)).toBe(false);
    expect(dialog.parentElement).toBe(document.body);
    expect(dialog.className).toMatch(/\bfixed\b/);
    expect(dialog.className).toMatch(/\bz-60\b/);
    expect(dialog.textContent).toMatch(/past the review days/);
    expect(document.activeElement).toBe(dialog);
  });

  it('closes on Escape and gives the focus back to the button', () => {
    renderInBand();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'How is Overdue counted?' }));
  });

  it('closes on a press outside, but not on a press inside the panel', () => {
    const dialog = renderInBand();
    fireEvent.pointerDown(dialog);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers the register and returns to the button when Tab leaves the panel', () => {
    const onOpen = vi.fn();
    renderInBand(onOpen);
    const open = screen.getByRole('button', { name: 'Open these in the register' });
    fireEvent.click(open);
    expect(onOpen).toHaveBeenCalledTimes(1);
    open.focus();
    fireEvent.keyDown(open, { key: 'Tab' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'How is Overdue counted?' }));
  });
});
