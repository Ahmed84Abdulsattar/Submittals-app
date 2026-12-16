import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Sidebar } from './sidebar';
import { SidebarButton, SidebarItem, SidebarSection } from './sidebar-item';

function Harness(props: { start?: boolean; variant?: 'rail' | 'drawer'; onClose?: () => void; noLogo?: boolean }) {
  const [collapsed, setCollapsed] = useState(props.start ?? false);
  return (
    <>
      <input aria-label="Search" />
      <Sidebar
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        variant={props.variant}
        open
        onClose={props.onClose}
        logo={props.noLogo ? undefined : <span>Innovo</span>}
        footer={<SidebarButton icon="theme" label="Dark theme" onClick={() => undefined} />}
      >
        <SidebarSection label="Overview">
          <SidebarItem href="/dashboard" icon="dashboard" label="Dashboard" current />
          <SidebarItem href="/progress" icon="progress" label="Progress" />
        </SidebarSection>
        <SidebarSection label="Logs">
          <SidebarItem href="/register" icon="register" label="Register" />
        </SidebarSection>
      </Sidebar>
    </>
  );
}

describe('Sidebar', () => {
  it('is a labelled nav landmark with sections and the current page marked', () => {
    render(<Harness />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Progress' })).not.toHaveAttribute('aria-current');
    expect(within(nav).getByRole('region', { name: 'Overview' })).toBeInTheDocument();
    expect(within(nav).getByRole('region', { name: 'Logs' })).toBeInTheDocument();
  });

  it('is 248 px with the logo when expanded and 72 px without it when collapsed', () => {
    const { container } = render(<Harness />);
    const root = container.querySelector('[data-collapsed]') as HTMLElement;
    expect(root.style.inlineSize).toBe('var(--nav-w-expanded)');
    expect(screen.getByText('Innovo')).toBeInTheDocument();
    expect(root).toHaveAttribute('data-collapsed', 'false');
  });

  it('collapses with the toggle: aria-expanded flips, labels stay in the accessible name, logo is hidden', async () => {
    const { container } = render(<Harness />);
    const toggle = screen.getByRole('button', { name: 'Collapse navigation' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAttribute('aria-controls', screen.getByRole('navigation').id);
    await userEvent.click(toggle);
    const expand = screen.getByRole('button', { name: 'Expand navigation' });
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Innovo')).toBeNull();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    expect((container.querySelector('[data-collapsed]') as HTMLElement).style.inlineSize).toBe(
      'var(--nav-w-collapsed)',
    );
  });

  it('toggles with "[" unless focus is in a field', async () => {
    render(<Harness />);
    await userEvent.keyboard('[[');
    expect(screen.getByRole('button', { name: 'Expand navigation' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('textbox', { name: 'Search' }));
    await userEvent.keyboard('[[');
    expect(screen.getByRole('button', { name: 'Expand navigation' })).toBeInTheDocument();
  });

  it('shows a tooltip with the label at the inline end of a collapsed item, on focus too', async () => {
    render(<Harness start />);
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    const link = screen.getByRole('link', { name: 'Dashboard' });
    link.focus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Dashboard');
  });

  it('sizes rows by the rail density (40 / 36 px, 44 px without it) and keeps them focusable in order', async () => {
    render(<Harness />);
    expect(screen.getByRole('link', { name: 'Register' })).toHaveClass('min-h-[var(--nav-row,2.75rem)]');
    await userEvent.tab(); // search field
    await userEvent.tab(); // the toggle in the panel header
    expect(screen.getByRole('button', { name: 'Collapse navigation' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveFocus();
  });
});

describe('Sidebar fit (D56)', () => {
  it('scrolls the list without a visible bar in the rail, expanded and collapsed', async () => {
    render(<Harness />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav).toHaveClass('overflow-y-auto', '[scrollbar-width:none]', '[&::-webkit-scrollbar]:hidden');
    await userEvent.click(screen.getByRole('button', { name: 'Collapse navigation' }));
    expect(screen.getByRole('navigation', { name: 'Main' })).toHaveClass('[scrollbar-width:none]');
  });

  it('tightens the rail (40 px rows, 36 px and 32 px on short windows); the drawer has 40 px rows and no empty head', () => {
    const { container, unmount } = render(<Harness />);
    const rail = container.querySelector('[data-collapsed]') as HTMLElement;
    expect(rail.className).toContain('[--nav-row:2.5rem]');
    expect(rail.className).toContain('[@media(min-height:861px)_and_(max-height:960px)]:[--nav-row:2.25rem]');
    expect(rail.className).toContain('[@media(max-height:860px)]:[--nav-row:2rem]');
    expect(rail.querySelector('[data-nav-head]')).not.toBeNull();
    unmount();
    render(<Harness variant="drawer" noLogo />);
    const dialog = screen.getByRole('dialog', { name: 'Menu' });
    expect(dialog.innerHTML).toContain('[--nav-row:2.5rem]');
    expect(dialog.innerHTML).not.toContain('max-height:860px');
    // The drawer's own title bar heads it: without a logo there is no second, empty head above the first group.
    expect(dialog.querySelector('[data-nav-head]')).toBeNull();
    expect(rail.isConnected).toBe(false);
  });
});

describe('Sidebar entries below the fold', () => {
  const sized = (nav: HTMLElement, scrollHeight: number, clientHeight: number) => {
    Object.defineProperty(nav, 'scrollHeight', { configurable: true, value: scrollHeight });
    Object.defineProperty(nav, 'clientHeight', { configurable: true, value: clientHeight });
  };

  it('shows no cue when every entry fits', () => {
    render(<Harness />);
    expect(screen.queryByRole('button', { name: 'More pages below' })).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Main' })).toHaveAttribute('data-more', 'false');
  });

  it('fades the list and offers a button that scrolls on while entries are hidden, until the end is reached', () => {
    render(<Harness />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    sized(nav, 600, 300);
    fireEvent.scroll(nav);
    expect(nav).toHaveAttribute('data-more', 'true');
    expect(nav.className).toContain('mask-image');
    const scrollTo = vi.fn();
    nav.scrollTo = scrollTo;
    fireEvent.click(screen.getByRole('button', { name: 'More pages below' }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 600, behavior: 'smooth' });
    nav.scrollTop = 300;
    fireEvent.scroll(nav);
    expect(screen.queryByRole('button', { name: 'More pages below' })).toBeNull();
  });
});

describe('Sidebar drawer', () => {
  it('opens as a dialog from the inline start with full labels and no collapse toggle', () => {
    render(<Harness variant="drawer" start />);
    const dialog = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(dialog).getByRole('link', { name: 'Register' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /navigation/ })).toBeNull();
    expect(dialog).toHaveClass('ui-on-dark');
    expect(within(dialog).getByText('Innovo')).toBeInTheDocument();
  });

  it('closes on navigation, Esc and the close button', async () => {
    const onClose = vi.fn();
    render(<Harness variant="drawer" onClose={onClose} />);
    await userEvent.click(screen.getByRole('link', { name: 'Register' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
