'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { CommandCenter } from './commands/command-center';
import { CompactHeader } from './compact-header';
import { useFocusStartOnEnter } from './focus-start';
import { PageEnter } from './page-enter';
import { RouteTransitionProvider } from './route-transition';
import { MockUnavailableBanner } from './mock-unavailable-banner';
import { AuthGate, isBareRoute } from '../session';
import { useNavState } from './nav-state';
import { ProjectLinkNotice } from './project-link-notice';
import type { NavPreference } from './preferences';
import { SidePanel } from './side-panel';
import { SkipLink } from './skip-link';
import { TopBar } from './top-bar';

interface AppShellProps {
  children: ReactNode;
  /** Saved panel preference, read from the cookie on the server (no layout jump on load). */
  initialNav?: NavPreference;
}

/** Content margin beside the fixed panel: 100 px for the rail; 272 px for the expanded panel from 1280 px (v3 §12.3). */
const contentOffset = (collapsed: boolean): string => (collapsed ? 'lg:ms-[100px]' : 'lg:ms-[100px] xl:ms-[272px]');

/**
 * Page frame shared by every route: skip link, side panel (rail, or drawer on phones), content column. The page ends
 * where its content ends: the API / demo-mode note lives in the side panel foot (audit A12).
 * The sign-in screens have no panel. The AuthGate keeps signed-out visitors on /login.
 */
export function AppShell({ children, initialNav = 'expanded' }: AppShellProps) {
  const pathname = usePathname();
  const nav = useNavState(initialNav);
  const bare = isBareRoute(pathname);
  useFocusStartOnEnter(bare);
  return (
    <RouteTransitionProvider>
      {/* The palette and shortcuts exist inside the app only (not on the sign-in screens). */}
      <CommandCenter enabled={!bare}>
      <div className="min-h-dvh" data-nav={nav.collapsed ? 'collapsed' : 'expanded'}>
        <SkipLink />
        {!bare && (
          <SidePanel collapsed={nav.collapsed} onCollapsedChange={nav.setCollapsed} overlay={nav.overlay} />
        )}
        <div className={`flex min-h-dvh min-w-0 flex-col ${bare ? '' : contentOffset(nav.collapsed)}`}>
          <TopBar drawerOpen={nav.drawerOpen} onDrawerOpenChange={nav.setDrawerOpen} />
          <MockUnavailableBanner />
          {!bare && <CompactHeader />}
          {/* `ui-vt-page`: the one root named "page" in route transitions (v4 §14.4.3); panel and canvas stay live. */}
          <main id="main" tabIndex={-1} className="ui-vt-page mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 outline-none sm:px-6">
            <AuthGate>
              {!bare && <ProjectLinkNotice />}
              <PageEnter>{children}</PageEnter>
            </AuthGate>
          </main>
        </div>
      </div>
      </CommandCenter>
    </RouteTransitionProvider>
  );
}
