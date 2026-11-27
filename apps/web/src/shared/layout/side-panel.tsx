'use client';

import Link from 'next/link';
import { Sidebar } from '@innovo/ui';
import { navMessages } from './messages';
import { NavFooter, NavSections } from './nav-content';
import type { Theme } from './preferences';

export function BrandLogo() {
  return (
    <Link href="/" aria-label={navMessages.home} className="ui-focus flex min-h-11 items-center rounded-lg pe-3 transition-opacity duration-200 hover:opacity-80 active:opacity-70">
      <img src="/innovo-white.svg" alt="" width={132} height={28} className="h-7 w-auto max-w-none" />
    </Link>
  );
}

interface SidePanelProps {
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  /** True below 1280 px only: the expanded rail floats and closes on navigation / Esc. The pinned wide panel never does. */
  overlay: boolean;
  theme: Theme;
}

/**
 * Floating glass rail for 1024 px and up (v3 §12.3): `fixed`, outside any scroll container, so the document scrolls and
 * the panel never moves. The Sidebar insets itself 12 px, so the fixed column is one viewport tall. Below 1280 px the
 * expanded rail floats over the content (`overlay`); the content keeps its 100 px margin. From 1280 px the panel is pinned:
 * choosing a link or pressing Esc leaves it as it is (only its collapse button, or "[", changes the saved choice).
 */
export function SidePanel({ collapsed, onCollapsedChange, overlay, theme }: SidePanelProps) {
  return (
    <div className="fixed inset-y-0 start-0 z-30 hidden h-dvh lg:block">
      <Sidebar
        collapsed={collapsed}
        onCollapsedChange={onCollapsedChange}
        overlay={overlay}
        logo={<BrandLogo />}
        footer={<NavFooter theme={theme} />}
        label="Main"
      >
        <NavSections />
      </Sidebar>
    </div>
  );
}
