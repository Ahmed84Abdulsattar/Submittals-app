import { Inject, Injectable } from '@nestjs/common';
import type {
  AppConfig,
  CreateUser,
  CreatedUser,
  ResetPasswordResponse,
  UpdateUser,
  User,
  UserList,
} from '@innovo/contracts';
import { CORRECTABLE_FIELDS } from '@innovo/domain';
import { CLOCK, type Clock } from '../../../platform/clock';
import { AUDIT_TRAIL, UNIT_OF_WORK, type AuditTrail, type UnitOfWork } from '../../../platform/persistence';
import { APP_CONFIG, type AppConfig as DeploymentConfig } from '../../../platform/config';
import {
  EmailDomainNotAllowedError,
  EmailTakenError,
  LastAdminError,
  OwnAccountError,
  UnknownProjectsError,
  UserNotFoundError,
  hasAllowedDomain,
  normaliseEmail,
  patchEndsSessions,
  patchRemovesAdmin,
  patchShutsOutSelf,
} from '../domain';
import { ProjectMemberships } from './project-memberships';
import {
  IDENTITY_SETTINGS,
  PASSWORD_GENERATOR,
  PASSWORD_HASHER,
  SESSION_REPOSITORY,
  USER_REPOSITORY,
  type IdentitySettings,
  type PasswordGenerator,
  type PasswordHasher,
  type SessionRepository,
  type UserRepository,
} from './ports';

/** GET /users (admin): every account with its status and projects; never a password. */
@Injectable()
export class ListUsers {
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  async execute(): Promise<UserList> {
    return { items: await this.users.list() };
  }
}

async function requireView(users: UserRepository, id: string): Promise<User> {
  const view = await users.viewOf(id);
  if (view === null) throw new UserNotFoundError(id);
  return view;
}

/** POST /users (admin): creates an account on the allowed domain with a random temporary password shown once. */
@Injectable()
export class CreateUserUseCase {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(ProjectMemberships) private readonly memberships: ProjectMemberships,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(PASSWORD_GENERATOR) private readonly generator: PasswordGenerator,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(IDENTITY_SETTINGS) private readonly settings: IdentitySettings,
  ) {}

  async execute(input: CreateUser, actorId: string): Promise<CreatedUser> {
    const email = normaliseEmail(input.email);
    if (!hasAllowedDomain(email, this.settings.allowedEmailDomain))
      throw new EmailDomainNotAllowedError(this.settings.allowedEmailDomain);
    if ((await this.users.findByEmail(email)) !== null) throw new EmailTakenError();
    const projectIds = [...new Set(input.projectIds ?? [])];
    const unknown = await this.memberships.unknownProjectIds(projectIds);
    if (unknown.length > 0) throw new UnknownProjectsError(unknown);
    const temporaryPassword = this.generator.generate(email);
    const passwordHash = await this.hasher.hash(temporaryPassword);
    const user = await this.unitOfWork.run(async () => {
      const id = await this.users.create({
        email,
        name: input.name,
        role: input.role,
        passwordHash,
        createdBy: actorId,
      });
      await this.memberships.replaceUserProjects(id, projectIds, actorId);
      await this.audit.record({
        actorId,
        action: 'user.created',
        entityType: 'user',
        entityId: id,
        projectId: null,
        after: { email, role: input.role, projectIds },
      });
      return requireView(this.users, id);
    });
    return { user, temporaryPassword };
  }
}

/**
 * PATCH /users/{id} (admin): name, role, status, projects. Administrators cannot disable or demote themselves, and the
 * last active admin cannot be disabled or demoted at all (the admin rows are locked for the transaction, so two concurrent demotions cannot both succeed). A role or status
 * change ends the user's sessions.
 */
@Injectable()
export class UpdateUserUseCase {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(ProjectMemberships) private readonly memberships: ProjectMemberships,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(userId: string, patch: UpdateUser, actorId: string): Promise<User> {
    const projectIds = patch.projectIds === undefined ? undefined : [...new Set(patch.projectIds)];
    if (projectIds !== undefined) {
      const unknown = await this.memberships.unknownProjectIds(projectIds);
      if (unknown.length > 0) throw new UnknownProjectsError(unknown);
    }
    return this.unitOfWork.run(async () => {
      const current = await this.users.findById(userId);
      if (current === null) throw new UserNotFoundError(userId);
      const ownChange = patchShutsOutSelf(current, patch, actorId);
      if (ownChange !== null) throw new OwnAccountError(ownChange);
      if (patchRemovesAdmin(current, patch)) {
        const admins = await this.users.lockActiveAdmins();
        if (!admins.some((id) => id !== userId)) throw new LastAdminError();
      }
      await this.users.update(userId, patch);
      if (projectIds !== undefined)
        await this.memberships.replaceUserProjects(userId, projectIds, actorId);
      if (patchEndsSessions(current, patch))
        await this.sessions.revokeAllOfUser(userId, this.clock.now());
      await this.audit.record({
        actorId,
        action: 'user.updated',
        entityType: 'user',
        entityId: userId,
        projectId: null,
        after: { ...patch },
      });
      return requireView(this.users, userId);
    });
  }
}

/**
 * POST /users/{id}/reset-password (admin): a new random temporary password (shown once), the account unlocked, the
 * user must change it at the next login and every session of the user ends.
 */
@Injectable()
export class ResetUserPassword {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(PASSWORD_GENERATOR) private readonly generator: PasswordGenerator,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(userId: string, actorId: string): Promise<ResetPasswordResponse> {
    const account = await this.users.findById(userId);
    if (account === null) throw new UserNotFoundError(userId);
    const temporaryPassword = this.generator.generate(account.email);
    const passwordHash = await this.hasher.hash(temporaryPassword);
    const now = this.clock.now();
    await this.unitOfWork.run(async () => {
      await this.users.setPassword(userId, passwordHash, true, now);
      await this.sessions.revokeAllOfUser(userId, now);
      await this.audit.record({
        actorId,
        action: 'user.password_reset',
        entityType: 'user',
        entityId: userId,
        projectId: null,
      });
    });
    return { temporaryPassword };
  }
}

/** GET /app-config: deployment switches the UI and the corrections rule share (ADR-0012), and the business day. */
@Injectable()
export class GetAppConfig {
  constructor(
    @Inject(IDENTITY_SETTINGS) private readonly settings: IdentitySettings,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: Pick<DeploymentConfig, 'businessTimeZone'>,
  ) {}

  execute(): AppConfig {
    return {
      allowLogEdits: this.settings.allowLogEdits,
      sharepointConfigured: this.settings.sharepointConfigured,
      allowedEmailDomain: this.settings.allowedEmailDomain,
      correctableFields: {
        SD: [...CORRECTABLE_FIELDS.SD],
        MS: [...CORRECTABLE_FIELDS.MS],
        AB: [...CORRECTABLE_FIELDS.AB],
      },
      today: this.clock.today(),
      businessTimeZone: this.config.businessTimeZone,
    };
  }
}
