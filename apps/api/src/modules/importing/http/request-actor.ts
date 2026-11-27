import type { RequestAuth } from '../../../common';
import type { Actor } from '../application/ports';

/** The caller as the use cases see them: who, whether admin, and the permissions of their role. */
export const actorOf = (auth: RequestAuth): Actor => ({
  userId: auth.user.id,
  isAdmin: auth.user.role === 'ADMIN',
  permissions: new Set<string>(auth.permissions),
});
