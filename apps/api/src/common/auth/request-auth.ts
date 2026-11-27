import type { Permission } from '@innovo/contracts';
import type { SessionUser } from './ports';

/** What the guard attaches to a request after the session, permission and project checks. */
export interface RequestAuth {
  readonly sessionId: string;
  readonly user: SessionUser;
  readonly permissions: readonly Permission[];
  /** Set when the route has a `:projectId` and the caller may reach it. */
  readonly projectId?: string;
  /** Active projects the caller may see, for routes that span projects (portfolio). */
  visibleProjectIds(): Promise<readonly string[]>;
}

declare global {
  // The Express namespace is the documented augmentation point for request properties.
  // eslint-disable-next-line @typescript-eslint/no-namespace -- Express type augmentation requires a namespace
  namespace Express {
    interface Request {
      id: string;
      auth?: RequestAuth;
    }
  }
}
