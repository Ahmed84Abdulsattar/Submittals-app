'use client';

import { SidebarItem, SidebarSection } from '@innovo/ui';
import { useQuery } from '@tanstack/react-query';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { queryKeys, useApiClient } from '../api';
import { useMe } from '../session';
import { ApiStatus } from './api-status';
import { isNavItemActive, navLabel, NAV_SECTIONS, panelItems } from './nav-items';
import {
  dashboardCodeOf,
  parseStoredScope,
  readStoredScope,
  scopeOfPage,
  scopedHref,
  writeStoredScope,
  type NavScope,
} from './nav-scope';
import { PanelLink } from './panel-link';
import { useNavItems } from './use-nav-items';
import { UserMenu } from './user-menu';

const never = (): (() => void) => () => undefined;

/**
 * The project and log in view (ADR-0026): read from the page's URL, kept for the tab, so the panel's links open the
 * next page on the same project and log. A project dashboard names its project by code; the project list (already
 * loaded by that page) gives the id. Nobody signed in: nothing is asked, the sign-in page follows.
 */
function useNavScope(pathname: string): NavScope {
  const search = useSearchParams().toString();
  const client = useApiClient();
  const { me, unauthenticated } = useMe();
  const signedIn = me !== undefined && !unauthenticated;
  const stored = useSyncExternalStore(never, readStoredScope, () => null);
  const list = useQuery({
    queryKey: queryKeys.projects(),
    queryFn: () => client.listProjects(),
    enabled: signedIn && dashboardCodeOf(pathname) !== null,
  });
  const projects = list.data?.items;
  const scope = useMemo(() => {
    const idOfCode = (code: string) => projects?.find((p) => p.code.toLowerCase() === code.toLowerCase())?.id;
    return scopeOfPage(pathname, new URLSearchParams(search), parseStoredScope(stored), idOfCode);
  }, [pathname, search, stored, projects]);
  useEffect(() => writeStoredScope(scope), [scope]);
  return scope;
}

function SectionList({ pathname, scope }: { pathname: string; scope: NavScope }) {
  const items = panelItems(useNavItems());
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
                href={scopedHref(item.href, scope)}
                icon={item.icon}
                label={navLabel(item)}
                current={isNavItemActive(item.href, pathname)}
                linkComponent={PanelLink}
              />
            ))}
          </SidebarSection>
        );
      })}
    </>
  );
}

/**
 * Sections and links, shared by the rail and the phone drawer. A page appears only for who can do something on it. The
 * links carry the project and log in view. No Suspense boundary here: it would hydrate after the shell, and a user
 * answer that arrived in between (the admin links) would no longer match the server's HTML. The root layout reads
 * cookies, so no page is prerendered without its URL.
 */
export function NavSections() {
  const pathname = usePathname();
  return <SectionList pathname={pathname} scope={useNavScope(pathname)} />;
}

/**
 * Footer of the rail and drawer: the user menu (which holds the theme switch, change password and log out) and, under
 * it, the 11 px API note (the collapse toggle is built into the rail). The theme switch is not a row of its
 * own: it is used once, and its row pushed the last pages of the list off a 768 px laptop (ADR-0026). No Search item
 * (D56): Ctrl/⌘ K opens the palette; phones get the bar's search button.
 */
export function NavFooter() {
  return (
    <>
      <UserMenu />
      <ApiStatus />
    </>
  );
}
