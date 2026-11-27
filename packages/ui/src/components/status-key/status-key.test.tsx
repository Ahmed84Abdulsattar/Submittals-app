import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Tooltip } from '../tooltip/tooltip';
import { StatusKey } from './status-key';

const items = [
  { code: 'A', description: 'Approved' },
  { code: 'UR', description: 'Under review' },
];

describe('StatusKey', () => {
  it('opens a list of every letter with its meaning, and Esc closes it', async () => {
    render(<StatusKey items={items} />);
    const button = screen.getByRole('button', { name: 'Key' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('img', { name: 'UR, Under review' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  it('closes on a tap outside', async () => {
    render(<StatusKey items={items} />);
    await userEvent.click(screen.getByRole('button', { name: 'Key' }));
    fireEvent.pointerDown(document.body);
    expect(screen.getByRole('button', { name: 'Key' })).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('Tooltip on touch', () => {
  it('opens on a tap and closes on a tap elsewhere', async () => {
    render(
      <Tooltip content="Approved">
        <button type="button">A</button>
      </Tooltip>,
    );
    const trigger = screen.getByRole('button', { name: 'A' });
    fireEvent.pointerUp(trigger, { pointerType: 'touch' });
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Approved');
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
