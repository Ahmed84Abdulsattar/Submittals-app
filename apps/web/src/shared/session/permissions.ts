'use client';

import type { Me, Permission } from '@innovo/contracts';
import { useMe } from './use-me';

/** True when the user holds the permission. Pure: use it outside React or with a `me` you already have. */
export const can = (me: Me | undefined, permission: Permission): boolean =>
  me?.permissions.includes(permission) ?? false;

/**
 * Whether the signed-in user holds the permission; false while the user is loading or signed out.
 * Use it only to hide or disable controls: the API enforces every permission itself.
 */
export function useCan(permission: Permission): boolean {
  return can(useMe().me, permission);
}
