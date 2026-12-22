'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { CommandCenter } from './commands/command-center';
import { useFocusStartOnEnter } from './focus-start';
import { RouteTransitionProvider, useRoutePending } from './route-transition';
import { AuthGate, isBareRoute } from '../session';
import { useNavState } from './nav-state';
import { ProjectLinkNotice } from './project-link-notice';
import { isScopedPage } from './nav-scope';
import { ScopeBar } from './scope-bar';
import type { NavPreference } from './preferences';
import { SidePanel } from './side-panel';
import { SkipLink } from './skip-link';
import { TopBar } from './top-bar';

interface AppShellProps {
  children: ReactNode;
  /** Saved panel preference, read from the cookie on the server (no layout jump on load). */
  initialNav?: NavPreference;
}

/**
 * Content margin beside the panel, which sits flush against the window edge: the 72 px rail; the 248 px expanded panel
 * from 1280 px (below that it floats over the content).
 */
const contentOffset = (collapsed: boolean): string => (collapsed ? 'lg:ms-[72px]' : 'lg:ms-[72px] xl:ms-[248px]');

/** The page column; busy from the click on a link to another page until that page is in (assistive tech hears it). */
function Main({ children }: { children: ReactNode }) {
  const busy = useRoutePending();
  return (
    // `ui-vt-page`: the one root named "page" in route transitions (v4 §14.4.3); panel and canvas stay live.
    <main
      id="main"
      tabIndex={-1}
      aria-busy={busy || undefined}
      className="ui-vt-page mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 outline-none sm:px-6"
    >
      {children}
    </main>
  );
}

/**
 * Page frame shared by every route: skip link, side panel (rail, or drawer on phones), content column. The page ends
 * where its content ends: the API note lives in the side panel foot (audit A12).
 * The sign-in screens have no panel. The AuthGate keeps signed-out visitors on /login.
 */
export function AppShell({ children, initialNav = 'expanded' }: AppShellProps) {
  const pathname = usePathname();
  const nav = useNavState(initialNav);
  const bare = isBareRoute(pathname);
  useFocusStartOnEnter(bare);
  return (
    <RouteTransitionProvider progressOffset={bare ? '' : contentOffset(nav.collapsed)}>
      {/* The palette and shortcuts exist inside the app only (not on the sign-in screens). */}
      <CommandCenter enabled={!bare}>
      <div className="min-h-dvh" data-nav={nav.collapsed ? 'collapsed' : 'expanded'}>
        <SkipLink />
        {!bare && (
          <SidePanel collapsed={nav.collapsed} onCollapsedChange={nav.setCollapsed} overlay={nav.overlay} />
        )}
        <div
          data-scoped={!bare && isScopedPage(pathname) ? '' : undefined}
          className={`flex min-h-dvh min-w-0 flex-col ${bare ? '' : contentOffset(nav.collapsed)}`}
        >
          <TopBar drawerOpen={nav.drawerOpen} onDrawerOpenChange={nav.setDrawerOpen} />
          {/* Project and log, chosen once for the dashboards and report pages (ADR-0026). */}
          {!bare && <ScopeBar />}
          <Main>
            <AuthGate>
              {!bare && <ProjectLinkNotice />}
              {children}
            </AuthGate>
          </Main>
        </div>
      </div>
      </CommandCenter>
    </RouteTransitionProvider>
  );
}
