import { Inject, Injectable } from '@nestjs/common';
import {
  ROLE_PERMISSIONS,
  checkPassword,
  passwordNeedsMessage,
  type ChangePassword,
  type Login,
  type Me,
} from '@innovo/contracts';
import { actorContext } from '../../../platform/actor-context';
import { CLOCK, type Clock } from '../../../platform/clock';
import { AUDIT_TRAIL, UNIT_OF_WORK, type AuditTrail, type UnitOfWork } from '../../../platform/persistence';
import { PasswordTooWeakError, UserNotFoundError, isAdminRole, normaliseEmail, type UserRole } from '../domain';
import { CredentialGuard } from './credential-guard';
import { ProjectMemberships } from './project-memberships';
import {
  IDENTITY_SETTINGS,
  PASSWORD_HASHER,
  SESSION_REPOSITORY,
  TOKEN_ISSUER,
  USER_REPOSITORY,
  type IdentitySettings,
  type PasswordHasher,
  type SessionRepository,
  type TokenIssuer,
  type UserRepository,
} from './ports';

export interface RequestMeta {
  readonly ip: string | null;
  readonly userAgent: string | null;
}

interface MeSubject {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly mustChangePassword: boolean;
}

/** Builds `Me` (contract): the caller with the permissions of the role and the projects they may see. */
@Injectable()
export class MeBuilder {
  constructor(@Inject(ProjectMemberships) private readonly memberships: ProjectMemberships) {}

  async build(subject: MeSubject): Promise<Me> {
    const projectIds =
      isAdminRole(subject.role)
        ? await this.memberships.allProjectIds()
        : await this.memberships.activeProjectIdsOfMember(subject.id);
    return {
      id: subject.id,
      name: subject.name,
      email: subject.email,
      role: subject.role,
      permissions: [...ROLE_PERMISSIONS[subject.role]],
      projectIds,
      mustChangePassword: subject.mustChangePassword,
    };
  }
}

/** POST /auth/login: e-mail + password; opens a server-side session (the controller sets the cookies). */
@Injectable()
export class LoginUser {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(TOKEN_ISSUER) private readonly tokens: TokenIssuer,
    @Inject(IDENTITY_SETTINGS) private readonly settings: IdentitySettings,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(CredentialGuard) private readonly credentials: CredentialGuard,
    @Inject(MeBuilder) private readonly meBuilder: MeBuilder,
  ) {}

  async execute(input: Login, meta: RequestMeta): Promise<{ me: Me; token: string }> {
    const email = normaliseEmail(input.email);
    const found = await this.users.findByEmail(email);
    const account = await this.credentials.verify(email, found, input.password, meta.ip);
    // ADR-0019: signed in from here on (the public route ran as AUTH); the Me answer reads the user's projects.
    actorContext.bindUser(account.id, account.role);
    const now = this.clock.now();
    const { token, tokenHash } = this.tokens.newToken();
    await this.sessions.create({
      userId: account.id,
      tokenHash,
      expiresAt: new Date(now.getTime() + this.settings.sessionIdleMinutes * 60_000),
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    await this.users.recordLogin(account.id, now);
    return { me: await this.meBuilder.build(account), token };
  }
}

/** POST /auth/logout: ends the session server-side and audits the sign-out (`user.logout`, D39). */
@Injectable()
export class LogoutUser {
  constructor(
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  execute(sessionId: string, userId: string, meta: RequestMeta): Promise<void> {
    return this.unitOfWork.run(async () => {
      await this.sessions.revoke(sessionId, this.clock.now());
      await this.audit.record({
        actorId: userId,
        action: 'user.logout',
        entityType: 'user',
        entityId: userId,
        projectId: null,
        ip: meta.ip,
      });
    });
  }
}

/** GET /me. */
@Injectable()
export class GetMe {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(MeBuilder) private readonly meBuilder: MeBuilder,
  ) {}

  async execute(userId: string): Promise<Me> {
    const account = await this.users.findById(userId);
    if (account === null) throw new UserNotFoundError(userId);
    return this.meBuilder.build(account);
  }
}

/**
 * POST /auth/change-password: the current password and a new one that meets the password rule (D61, else 422
 * PASSWORD_TOO_WEAK). Every session of the user ends, the current one included, and a new session is opened for the
 * caller (the controller sets its cookies): a session token taken before the change stops working. A wrong current
 * password counts as a failed login (ADR-0013) and is checked first, so the rule reveals nothing to a stranger.
 */
@Injectable()
export class ChangePasswordUseCase {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(CredentialGuard) private readonly credentials: CredentialGuard,
    @Inject(TOKEN_ISSUER) private readonly tokens: TokenIssuer,
    @Inject(IDENTITY_SETTINGS) private readonly settings: IdentitySettings,
  ) {}

  /** Returns the token of the caller's new session. */
  async execute(userId: string, input: ChangePassword, meta: RequestMeta): Promise<{ token: string }> {
    const found = await this.users.findById(userId);
    if (found === null) throw new UserNotFoundError(userId);
    const account = await this.credentials.verify(found.email, found, input.currentPassword, meta.ip);
    const failed = checkPassword(input.newPassword, { email: account.email, currentPassword: input.currentPassword });
    if (failed.length > 0) throw new PasswordTooWeakError(failed, passwordNeedsMessage(failed));
    const passwordHash = await this.hasher.hash(input.newPassword);
    const now = this.clock.now();
    const { token, tokenHash } = this.tokens.newToken();
    await this.unitOfWork.run(async () => {
      await this.users.setPassword(account.id, passwordHash, false, now);
      await this.sessions.revokeAllOfUser(account.id, now);
      await this.sessions.create({
        userId: account.id,
        tokenHash,
        expiresAt: new Date(now.getTime() + this.settings.sessionIdleMinutes * 60_000),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      await this.audit.record({
        actorId: account.id,
        action: 'user.password_changed',
        entityType: 'user',
        entityId: account.id,
        projectId: null,
        ip: meta.ip,
      });
    });
    return { token };
  }
}
