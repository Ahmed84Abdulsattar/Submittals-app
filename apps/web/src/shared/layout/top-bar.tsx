'use client';

import { Icon, Sidebar } from '@innovo/ui';
import { usePathname } from 'next/navigation';
import { useRef } from 'react';
import { isBareRoute } from '../session';
import { useCommandCenter } from './commands/command-center';
import { navMessages } from './messages';
import { NavFooter, NavSections } from './nav-content';
import type { Theme } from './preferences';
import { BrandLogo } from './side-panel';
import { UserMenu } from './user-menu';

const ICON_BUTTON = 'ui-focus grid size-11 place-items-center rounded-lg hover:bg-white/6';

/** Opens the command palette (touch has no Ctrl/⌘ K). */
function SearchButton() {
  const { openPalette } = useCommandCenter();
  return (
    <button type="button" aria-label={navMessages.search} onClick={openPalette} className={`${ICON_BUTTON} ms-auto`}>
      <Icon name="search" />
    </button>
  );
}

interface TopBarProps {
  drawerOpen: boolean;
  onDrawerOpenChange: (open: boolean) => void;
  theme: Theme;
}

/**
 * Phone-only bar (< 1024 px, 56 px, slate): menu button, logo, search and user avatar. The menu opens the
 * navigation drawer; focus returns to the menu button when it closes. Search opens the command palette, which a
 * keyboard opens with Ctrl/⌘ K (the side panel has no Search item, D56). Hidden on the sign-in screens.
 */
export function TopBar({ drawerOpen, onDrawerOpenChange, theme }: TopBarProps) {
  const pathname = usePathname();
  const menuButton = useRef<HTMLButtonElement>(null);
  if (isBareRoute(pathname)) return null;

  const close = () => {
    onDrawerOpenChange(false);
    menuButton.current?.focus();
  };
  return (
    <header data-surface="dark" className="glass-chrome sticky top-0 z-30 flex h-14 items-center gap-1 px-2 text-white lg:hidden">
      <button
        ref={menuButton}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={drawerOpen}
        aria-label={navMessages.openMenu}
        onClick={() => onDrawerOpenChange(true)}
        className={ICON_BUTTON}
      >
        <Icon name="menu" />
      </button>
      <BrandLogo />
      <SearchButton />
      <div>
        <UserMenu compact />
      </div>
      <Sidebar
        variant="drawer"
        open={drawerOpen}
        onClose={close}
        collapsed={false}
        onCollapsedChange={() => undefined}
        drawerTitle={navMessages.menuTitle}
        footer={<NavFooter theme={theme} />}
      >
        <NavSections />
      </Sidebar>
    </header>
  );
}
