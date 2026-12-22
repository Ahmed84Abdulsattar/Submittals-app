import type { Permission } from '@innovo/contracts';
import type { SessionUser } from './ports';
import type { RequestAuth } from './request-auth';

/** An admin sees every project, archived ones too, and may do every admin action. */
export const isAdmin = (user: Pick<SessionUser, 'role'>): boolean => user.role === 'ADMIN';

/** The signed-in caller as the use cases see them: who, whether admin, and the permissions of their role. */
export interface Caller {
  readonly userId: string;
  readonly isAdmin: boolean;
  readonly permissions: ReadonlySet<Permission>;
}

export function callerOf(auth: RequestAuth): Caller {
  return { userId: auth.user.id, isAdmin: isAdmin(auth.user), permissions: new Set(auth.permissions) };
}
