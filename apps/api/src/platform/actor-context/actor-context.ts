import { AsyncLocalStorage } from 'node:async_hooks';

/** The four user roles of ADR-0013 (same values as the `UserRole` enum and contracts `Role`). */
export type ActorRole = 'ADMIN' | 'TECHNICAL_MANAGER' | 'ENGINEER' | 'VIEWER';

/**
 * Who the database work of the current async flow runs for (ADR-0019). The database layer turns it into the
 * transaction-local settings `app.user_id` / `app.user_role` that the row-level security policies read.
 * - `none`: no context at all (fail closed: project data and identity tables return no rows).
 * - `auth`: a request whose user is not known yet (public routes, the guard's own session lookup): identity tables only.
 * - `user`: a signed-in user; project data is limited to the user's projects (admins see every project).
 * - `system`: the worker, job handlers and system work started on a user's behalf (sync, KPI refresh): every row.
 */
export type Actor =
  | { readonly kind: 'none' }
  | { readonly kind: 'auth' }
  | { readonly kind: 'user'; readonly userId: string; readonly role: ActorRole }
  | { readonly kind: 'system'; readonly userId: string | null };

/**
 * What a log line written in the flow says about where it came from: the HTTP request id, or the job and its id.
 * Added to every line by the logger (common/logging), so a line from a use case can be tied to its request or job.
 */
export interface Trace {
  readonly requestId?: string;
  readonly job?: string;
  readonly jobId?: string;
}

const NONE: Actor = { kind: 'none' };
const AUTH: Actor = { kind: 'auth' };
const NO_TRACE: Trace = Object.freeze({});

/** Mutable per flow, so the auth guard can bind the user for the rest of the request it runs in. */
interface Holder {
  actor: Actor;
  readonly trace: Trace;
}

const storage = new AsyncLocalStorage<Holder>();

/**
 * Ambient actor of the current async flow (AsyncLocalStorage). Opened per HTTP request by a middleware, bound to the
 * user by the auth guard, switched to `system` by job handlers. Pure Node: no Nest, no Prisma (platform kernel).
 */
export const actorContext = {
  /** Opens the holder of one HTTP request; the request starts as `auth` until the guard binds a user. */
  runRequest<T>(work: () => T, requestId?: string): T {
    return storage.run({ actor: AUTH, trace: requestId === undefined ? NO_TRACE : { requestId } }, work);
  },

  /**
   * Binds the signed-in user to the open request holder. Without one (an app without the database module, e.g. the
   * HTTP-layer tests with fakes) it does nothing: the database work then runs without a context, which fails closed.
   */
  bindUser(userId: string, role: ActorRole): void {
    const holder = storage.getStore();
    if (holder !== undefined) holder.actor = { kind: 'user', userId, role };
  },

  /** Runs `work` as the given actor (a new holder: the caller's holder is not changed); keeps the caller's trace unless given. */
  runAs<T>(actor: Actor, work: () => T, trace: Trace = actorContext.trace()): T {
    return storage.run({ actor, trace }, work);
  },

  /** Runs `work` as the system, keeping the user id of a signed-in caller (audit, `created_by`) and the trace. */
  runAsSystem<T>(work: () => T): T {
    const current = actorContext.current();
    const userId = current.kind === 'user' || current.kind === 'system' ? current.userId : null;
    return storage.run({ actor: { kind: 'system', userId }, trace: actorContext.trace() }, work);
  },

  /** The actor of the current flow; `none` outside any context. */
  current(): Actor {
    return storage.getStore()?.actor ?? NONE;
  },

  /** The request or job of the current flow; empty outside any context. */
  trace(): Trace {
    return storage.getStore()?.trace ?? NO_TRACE;
  },
};

const requestIdOf = (request: unknown): string | undefined =>
  typeof request === 'object' && request !== null && 'id' in request && typeof request.id === 'string'
    ? request.id
    : undefined;

/**
 * HTTP middleware (any Express-compatible `next`): opens the request's holder, so everything after it (guards,
 * interceptors, the handler, their awaits) shares one actor that the auth guard binds, and the request id that the
 * request logging set before it. Registered after the body parsers (PrismaModule), whose stream callbacks would
 * otherwise lose the async context.
 */
export function actorContextMiddleware(request: unknown, _response: unknown, next: () => void): void {
  actorContext.runRequest(next, requestIdOf(request));
}
