import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DataTable } from '../data-table/data-table';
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

  it('Tab closes the menu and moves on from its button, not from the end of the page', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Menu label="More" items={[{ id: 'rename', label: 'Rename', onSelect: () => undefined }]} />
        <button type="button">Next control</button>
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.tab();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByRole('button', { name: 'Next control' })).toHaveFocus();
  });

  it('runs the item and closes', async () => {
    const user = userEvent.setup();
    const { onDelete } = setup();
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete file' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('marks a running entry busy with a spinner and ignores choosing it again', async () => {
    const user = userEvent.setup();
    const onEnable = vi.fn();
    render(<Menu label="More" items={[{ id: 'enable', label: 'Enable', loading: true, onSelect: onEnable }]} />);
    await user.click(screen.getByRole('button', { name: 'More' }));
    const entry = screen.getByRole('menuitem', { name: 'Enable' });
    expect(entry).toHaveAttribute('aria-busy', 'true');
    expect(entry).toHaveAttribute('aria-disabled', 'true');
    expect(entry.querySelector('.ui-spinner')).not.toBeNull();
    await user.click(entry);
    expect(onEnable).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('is described by its note, and a click in it does not open the row behind', async () => {
    const onRow = vi.fn();
    const menu = <Menu label="Actions for Ann" trigger={<span aria-hidden="true">...</span>} note="Your own password" items={[{ id: 'edit', label: 'Edit', onSelect: () => undefined }]} />;
    render(<DataTable caption="Users" columns={[{ id: 'actions', header: 'Actions', cell: () => menu }]} rows={['ann']} getRowId={(id) => id} onRowClick={onRow} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Ann' }));
    expect(screen.getByRole('menu')).toHaveAccessibleDescription('Your own password');
    fireEvent.click(screen.getByText('Your own password'));
    expect(onRow).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('follows its button when the page scrolls, closes on a resize and on a press outside', () => {
    setup();
    const button = screen.getByRole('button', { name: 'More' });
    const at = (bottom: number) => vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({ top: bottom - 44, bottom, left: 100, right: 144, width: 44, height: 44, x: 100, y: bottom - 44, toJSON: () => undefined });
    at(200);
    fireEvent.click(button);
    expect(screen.getByRole('menu').style.top).toBe('204px');
    at(120);
    fireEvent.scroll(window);
    expect(screen.getByRole('menu').style.top).toBe('124px');
    fireEvent(window, new Event('resize'));
    expect(screen.queryByRole('menu')).toBeNull();
    // No room under the button: it opens upwards.
    at(window.innerHeight - 4);
    fireEvent.click(button);
    expect(screen.getByRole('menu')).toHaveAttribute('data-up', 'true');
    fireEvent.pointerDown(document.body);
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
