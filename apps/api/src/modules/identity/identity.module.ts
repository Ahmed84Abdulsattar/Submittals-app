import { Module } from '@nestjs/common';
import { SESSION_STORE } from '../../common';
import { APP_CONFIG, type AppConfig } from '../../platform/config';
import {
  ATTEMPT_LOG,
  AUDIT_TRAIL,
  ChangePasswordUseCase,
  CreateUserUseCase,
  CredentialGuard,
  GetAppConfig,
  GetMe,
  IDENTITY_SETTINGS,
  ListUsers,
  LoginUser,
  LogoutUser,
  MeBuilder,
  PASSWORD_GENERATOR,
  PASSWORD_HASHER,
  ProjectMemberships,
  PruneSignInHistory,
  PruneSignInHistoryRegistration,
  ResetUserPassword,
  SESSION_REPOSITORY,
  SIGN_IN_HISTORY,
  TOKEN_ISSUER,
  UNIT_OF_WORK,
  USER_REPOSITORY,
  UpdateUserUseCase,
  type IdentitySettings,
} from './application';
import { AuthController } from './http/auth.controller';
import { UsersController } from './http/users.controller';
import { PrismaAttemptLog, PrismaAuditTrail } from './infrastructure/prisma-audit-and-attempts';
import { PrismaUserDirectory } from './infrastructure/prisma-user-directory';
import { UserDirectory } from './application/user-directory';
import { PrismaProjectMemberships } from './infrastructure/prisma-project-memberships';
import { PrismaSessionRepository } from './infrastructure/prisma-session.repository';
import { PrismaSignInHistory } from './infrastructure/prisma-sign-in-history';
import { PrismaUserRepository } from './infrastructure/prisma-user.repository';
import { ThrottledPasswordHasher } from './infrastructure/throttled-hasher';
import {
  Argon2PasswordHasher,
  CookieTokenIssuer,
  PrismaUnitOfWork,
  RandomPasswordGenerator,
} from './infrastructure/security-adapters';

const USE_CASES = [
  CredentialGuard,
  MeBuilder,
  LoginUser,
  LogoutUser,
  GetMe,
  ChangePasswordUseCase,
  ListUsers,
  CreateUserUseCase,
  UpdateUserUseCase,
  ResetUserPassword,
  GetAppConfig,
  PruneSignInHistory,
  PruneSignInHistoryRegistration,
];

/**
 * Bounded context `identity` (docs/02 §3). Owner: be-core.
 * Admin-managed local accounts (ADR-0013): sessions, login with lockout, change-password, user management and the
 * deployment config. Implements the `SESSION_STORE` port of src/common and exports `ProjectMemberships` (who is a
 * member of which project) for the `projects` module.
 */
@Module({
  controllers: [AuthController, UsersController],
  providers: [
    ...USE_CASES,
    PrismaSessionRepository,
    { provide: SESSION_STORE, useExisting: PrismaSessionRepository },
    { provide: SESSION_REPOSITORY, useExisting: PrismaSessionRepository },
    { provide: USER_REPOSITORY, useClass: PrismaUserRepository },
    { provide: ATTEMPT_LOG, useClass: PrismaAttemptLog },
    { provide: AUDIT_TRAIL, useClass: PrismaAuditTrail },
    { provide: SIGN_IN_HISTORY, useClass: PrismaSignInHistory },
    // At most 4 argon2 runs at once per process, a bounded queue, then 429 (security review H1b).
    { provide: PASSWORD_HASHER, useFactory: () => new ThrottledPasswordHasher(new Argon2PasswordHasher()) },
    { provide: PASSWORD_GENERATOR, useClass: RandomPasswordGenerator },
    { provide: TOKEN_ISSUER, useClass: CookieTokenIssuer },
    { provide: UNIT_OF_WORK, useClass: PrismaUnitOfWork },
    { provide: ProjectMemberships, useClass: PrismaProjectMemberships },
    { provide: UserDirectory, useClass: PrismaUserDirectory },
    {
      provide: IDENTITY_SETTINGS,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): IdentitySettings => ({
        allowedEmailDomain: config.auth.allowedEmailDomain,
        sessionIdleMinutes: config.auth.sessionIdleMinutes,
        allowLogEdits: config.allowLogEdits,
        sharepointConfigured: config.sharepoint.enabled,
      }),
    },
  ],
  exports: [SESSION_STORE, ProjectMemberships, UserDirectory],
})
export class IdentityModule {}
