'use client';

import { SidebarButton, SidebarItem, SidebarSection } from '@innovo/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useCan } from '../session';
import { ApiStatus } from './api-status';
import { navMessages } from './messages';
import { ADMIN_NAV_ITEMS, isNavItemActive, navLabel, NAV_ITEMS, NAV_SECTIONS } from './nav-items';
import { THEME_COOKIE, type Theme } from './preferences';
import { UserMenu } from './user-menu';

/** Sections and links, shared by the rail and the phone drawer. Users appears only with the permission. */
export function NavSections() {
  const pathname = usePathname();
  const canManageUsers = useCan('users:manage');
  const items = canManageUsers ? [...NAV_ITEMS, ...ADMIN_NAV_ITEMS] : NAV_ITEMS;
  return (
    <>
      {NAV_SECTIONS.map((section) => {
        const sectionItems = items.filter((item) => item.section === section.id);
        if (sectionItems.length === 0) return null;
        return (
          <SidebarSection key={section.id} label={section.label}>
            {sectionItems.map((item) => (
              <SidebarItem
                key={item.href}
                href={item.href}
                icon={item.icon}
                label={navLabel(item)}
                current={isNavItemActive(item.href, pathname)}
                linkComponent={Link}
              />
            ))}
          </SidebarSection>
        );
      })}
    </>
  );
}

/** Switches `<html data-theme>` and remembers the choice in a cookie (read by the server, so no flash). */
function ThemeButton({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const toDark = theme === 'light';
  const onClick = () => {
    const next: Theme = toDark ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    setTheme(next);
  };
  return (
    <SidebarButton
      icon="theme"
      label={toDark ? navMessages.themeToDark : navMessages.themeToLight}
      onClick={onClick}
    />
  );
}

/**
 * Footer of the rail and drawer: theme toggle, user menu and, under it, the 11 px API / demo-mode note (the collapse
 * toggle is built into the rail). No Search item (D56): Ctrl/⌘ K opens the palette; phones get the bar's search button.
 */
export function NavFooter({ theme }: { theme: Theme }) {
  return (
    <>
      <ThemeButton initial={theme} />
      <UserMenu />
      <ApiStatus />
    </>
  );
}
