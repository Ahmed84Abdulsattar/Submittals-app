import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLE_PERMISSIONS, type EndpointAccess } from '@innovo/contracts';
import type { Request, Response } from 'express';
import type { Logger } from 'pino';
import { actorContext } from '../../platform/actor-context';
import { LOGGER } from '../logging/logger';
import { COMMON_OPTIONS, type CommonOptions } from '../options';
import {
  ProblemException,
  forbidden,
  notFound,
  unauthenticated,
} from '../problem/problem.exception';
import { isAdmin } from './caller';
import { ACCESS_KEY } from './decorators';
import {
  PROJECT_ACCESS,
  SESSION_STORE,
  type ProjectAccess,
  type SessionRecord,
  type SessionStore,
} from './ports';
import { assertCsrf, assertOriginAllowed, isPasswordChangeRoute } from './request-checks';
import type { RequestAuth } from './request-auth';
import { SessionCookies, readCookie, sha256 } from './session-cookie';

/** Absolute session lifetime when the options do not set one (SESSION_ABSOLUTE_HOURS). */
const DEFAULT_SESSION_ABSOLUTE_HOURS = 12;

/** Sessions touch the database at most this often. */
const TOUCH_INTERVAL_MS = 60_000;

/**
 * The global guard: every route must declare its access (`@Public`, `@Authenticated` or `@RequirePermission`), and the
 * checks run in this order: session, password-change allow-list, permission, project scope.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionCookies) private readonly cookies: SessionCookies,
    @Inject(COMMON_OPTIONS) private readonly options: CommonOptions,
    @Inject(SESSION_STORE) private readonly sessions: SessionStore,
    @Inject(PROJECT_ACCESS) private readonly projects: ProjectAccess,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    assertOriginAllowed(request, this.options);
    const access = this.reflector.getAllAndOverride<EndpointAccess | undefined>(ACCESS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (access === 'public') return true;
    if (access === undefined) {
      this.logger.error({ path: request.path }, 'route declares no access rule; refused');
      throw new ProblemException('FORBIDDEN', 'This route declares no permission.');
    }
    const { session, token, tokenHash } = await this.session(request);
    // ADR-0019: from here on the request's queries run as this user (row-level security); before, as `auth`.
    actorContext.bindUser(session.user.id, session.user.role);
    assertCsrf(request, this.cookies.csrfTokenFor(tokenHash), this.cookies.names.csrf);
    if (session.user.mustChangePassword && !isPasswordChangeRoute(request))
      throw new ProblemException(
        'PASSWORD_CHANGE_REQUIRED',
        'Change the temporary password first.',
      );
    const permissions = ROLE_PERMISSIONS[session.user.role];
    if (access !== 'session' && !permissions.includes(access))
      throw forbidden(`Missing permission ${access}.`);
    const projectId = await this.projectScope(request, session);
    request.auth = this.authOf(session, permissions, projectId);
    await this.touch(session, token, context.switchToHttp().getResponse<Response>());
    return true;
  }

  private async session(request: Request): Promise<{ session: SessionRecord; token: string; tokenHash: string }> {
    const token = readCookie(request, this.cookies.names.session);
    if (token === undefined || token === '') throw unauthenticated();
    const tokenHash = sha256(token);
    const session = await this.sessions.findByTokenHash(tokenHash);
    if (session === null || session.expiresAt.getTime() <= Date.now() || this.pastAbsoluteEnd(session, Date.now()))
      throw unauthenticated('The session has ended.');
    if (session.user.status === 'DISABLED') throw unauthenticated('The account is disabled.');
    return { session, token, tokenHash };
  }

  /** Central project scoping: admins reach any project; others only ACTIVE projects they are members of (else 404). */
  private async projectScope(
    request: Request,
    session: SessionRecord,
  ): Promise<string | undefined> {
    const raw: unknown = request.params['projectId'];
    if (typeof raw !== 'string') return undefined;
    const status = await this.projects.statusOf(raw);
    const admin = isAdmin(session.user);
    const reachable =
      status !== null &&
      (admin || (status === 'ACTIVE' && (await this.projects.isMember(session.user.id, raw))));
    if (!reachable) throw notFound(`Project "${raw}"`);
    return raw;
  }

  private authOf(
    session: SessionRecord,
    permissions: RequestAuth['permissions'],
    projectId: string | undefined,
  ): RequestAuth {
    let visible: Promise<readonly string[]> | undefined;
    return {
      sessionId: session.id,
      user: session.user,
      permissions,
      ...(projectId === undefined ? {} : { projectId }),
      visibleProjectIds: () => (visible ??= this.projects.visibleProjectIds(session.user)),
    };
  }

  /**
   * Slides the idle expiry, and re-issues the cookies with the new lifetime: the browser keeps the cookie exactly as long
   * as the server keeps the session (an active user is not signed out at the first idle time after sign-in).
   */
  private async touch(session: SessionRecord, token: string, response: Response): Promise<void> {
    const now = Date.now();
    if (now - session.lastSeenAt.getTime() < TOUCH_INTERVAL_MS) return;
    const idleEnd = now + this.options.auth.sessionIdleMinutes * 60_000;
    const expiresAt = Math.min(idleEnd, this.absoluteEnd(session));
    await this.sessions.extend(session.id, new Date(expiresAt), new Date(now));
    this.cookies.issue(response, token, expiresAt - now);
  }

  /** Sign-in time + SESSION_ABSOLUTE_HOURS: activity never keeps a session alive past it. */
  private absoluteEnd(session: SessionRecord): number {
    const hours = this.options.auth.sessionAbsoluteHours ?? DEFAULT_SESSION_ABSOLUTE_HOURS;
    return session.createdAt.getTime() + hours * 3_600_000;
  }

  private pastAbsoluteEnd(session: SessionRecord, now: number): boolean {
    return this.absoluteEnd(session) <= now;
  }
}
