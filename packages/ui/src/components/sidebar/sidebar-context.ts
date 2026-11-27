import { createContext, useContext } from 'react';

export interface SidebarState {
  /** True when the 72 px rail is showing (never true in the drawer). */
  collapsed: boolean;
  /** id of the navigation landmark (the toggle's aria-controls). */
  navId: string;
  setCollapsed: (collapsed: boolean) => void;
  /** Called after a link is followed: closes the drawer / collapses an overlaying rail. */
  onNavigate?: () => void;
}

export const SidebarContext = createContext<SidebarState>({
  collapsed: false,
  navId: 'main-nav',
  setCollapsed: () => undefined,
});

/** Read inside the sidebar's `footer` (or items) to adapt to the rail, e.g. hide a user name when collapsed. */
export function useSidebar(): SidebarState {
  return useContext(SidebarContext);
}
