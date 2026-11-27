import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Menu } from './menu';

const css = readFileSync(resolve(__dirname, '../../palette.css'), 'utf8');

function setup() {
  const onDelete = vi.fn();
  const onRename = vi.fn();
  render(
    <Menu
      label="More"
      items={[
        { id: 'rename', label: 'Rename', onSelect: onRename },
        { id: 'download', label: 'Download', onSelect: () => undefined },
        { id: 'delete', label: 'Delete file', tone: 'danger', onSelect: onDelete },
      ]}
    />,
  );
  return { onDelete, onRename };
}

describe('Menu', () => {
  it('opens on the first item, moves with arrows and letters, Esc refocuses the button', async () => {
    const user = userEvent.setup();
    setup();
    const button = screen.getByRole('button', { name: 'More' });
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Download' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Delete file' })).toHaveFocus();
    await user.keyboard('r');
    expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('runs the item and closes', async () => {
    const user = userEvent.setup();
    const { onDelete } = setup();
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete file' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('has one sliding highlight, not per-item backgrounds', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'More' }));
    const menu = screen.getByRole('menu');
    expect(menu.querySelectorAll('.ui-slide-hl')).toHaveLength(1);
    expect(screen.getByRole('menuitem', { name: 'Rename' }).className).not.toMatch(/hover:bg/);
    expect(css).toMatch(/\.ui-slide-hl\[data-placed\][^}]*transform 120ms var\(--ease-out-quart\)/);
    expect(css).toMatch(/\.ui-menu \{[^}]*ui-menu-in 180ms/);
  });
});
