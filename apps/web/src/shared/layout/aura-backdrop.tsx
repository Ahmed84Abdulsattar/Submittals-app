'use client';

import { Aura } from '@innovo/ui';

/**
 * Client wrapper for the still page backdrop: the server-rendered root layout must not import the `@innovo/ui` barrel.
 * Nothing in it moves, so it needs no pause or frame-time guard.
 */
export function AuraBackdrop() {
  return <Aura />;
}
