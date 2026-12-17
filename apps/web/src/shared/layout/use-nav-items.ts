'use client';

import { useMemo } from 'react';
import { useMe, can } from '../session';
import { visibleNavItems, type NavItem } from './nav-items';

/** The pages the signed-in user can do something on: the side panel, the command palette and the `g` shortcuts all read this. */
export function useNavItems(): readonly NavItem[] {
  const { me } = useMe();
  return useMemo(() => visibleNavItems((permission) => can(me, permission)), [me]);
}
