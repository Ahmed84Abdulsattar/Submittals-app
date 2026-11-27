import type { Actor } from '../platform/actor-context';

/**
 * The two transaction-local settings the row-level security policies read (ADR-0019, migration
 * 20261125100000_rls_least_privilege): `app.user_id` (uuid or '') and `app.user_role` (a user role, SYSTEM, AUTH or '').
 */
export interface DbSessionSettings {
  readonly userId: string;
  readonly role: string;
}

export function settingsOf(actor: Actor): DbSessionSettings {
  switch (actor.kind) {
    case 'user':
      return { userId: actor.userId, role: actor.role };
    case 'system':
      return { userId: actor.userId ?? '', role: 'SYSTEM' };
    case 'auth':
      return { userId: '', role: 'AUTH' };
    case 'none':
      return { userId: '', role: '' };
  }
}

/** Equal settings: a nested transaction may only join an outer one that runs for the same actor. */
export const sameSettings = (a: DbSessionSettings, b: DbSessionSettings): boolean =>
  a.userId === b.userId && a.role === b.role;
