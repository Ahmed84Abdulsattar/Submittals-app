import type { Role } from '@innovo/contracts';

/**
 * Ports the shared HTTP layer needs from the modules that own the data (users/auth and projects, backed by the
 * database module). The common layer never touches Prisma.
 */

export interface SessionUser {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: Role;
  readonly status: 'ACTIVE' | 'DISABLED';
  readonly mustChangePassword: boolean;
}

export interface SessionRecord {
  readonly id: string;
  readonly user: SessionUser;
  /** Sliding expiry: the store keeps the latest value written by `extend`. */
  readonly expiresAt: Date;
  /** Sign-in time: + SESSION_ABSOLUTE_HOURS is the end of the session however active it is (security review M1). */
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
}

/** Server-side sessions. The cookie carries a random token; the store only ever sees its SHA-256 hash. */
export interface SessionStore {
  findByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  /** Slides the expiry and records the activity. */
  extend(sessionId: string, expiresAt: Date, seenAt: Date): Promise<void>;
}
export const SESSION_STORE = Symbol('SESSION_STORE');

export type ProjectAccessStatus = 'ACTIVE' | 'PENDING' | 'ARCHIVED';

/** Project facts the edge needs to decide who may reach a project (docs/05 §10: PENDING projects are admins only). */
export interface ProjectAccess {
  /** The project's status, or null when it does not exist. */
  statusOf(projectId: string): Promise<ProjectAccessStatus | null>;
  isMember(userId: string, projectId: string): Promise<boolean>;
  /** Active projects the user may see (every active project for an admin). Used by portfolio routes. */
  visibleProjectIds(user: SessionUser): Promise<readonly string[]>;
}
export const PROJECT_ACCESS = Symbol('PROJECT_ACCESS');

/** The probes that `GET /api/ready` runs; `name` is shown when one fails. */
export interface HealthProbe {
  readonly name?: string;
  /** False: the app still works without this part, so a failure shows as `degraded` and the API stays ready. */
  readonly required?: boolean;
  ping(): Promise<void>;
}
export const HEALTH_PROBES = Symbol('HEALTH_PROBES');
