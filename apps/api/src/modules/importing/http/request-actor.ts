import { callerOf, type RequestAuth } from '../../../common';
import type { Actor } from '../application/ports';

/** The caller as the use cases see them: who, whether admin, and the permissions of their role. */
export const actorOf = (auth: RequestAuth): Actor => callerOf(auth);
