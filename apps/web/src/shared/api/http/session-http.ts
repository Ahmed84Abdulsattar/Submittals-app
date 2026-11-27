import {
  AppConfigSchema,
  CreatedUserSchema,
  DemoAccountListSchema,
  HealthResponseSchema,
  MeSchema,
  ResetDemoResponseSchema,
  ResetPasswordResponseSchema,
  SharePointPollResponseSchema,
  SharePointSignInResponseSchema,
  SharePointStatusSchema,
  UserListSchema,
  UserSchema,
  type AppConfig,
  type ChangePassword,
  type CreatedUser,
  type CreateUser,
  type DemoAccount,
  type DemoConfig,
  type HealthResponse,
  type Login,
  type Me,
  type ResetDemoResponse,
  type ResetPasswordResponse,
  type SharePointDeviceCode,
  type SharePointPollResponse,
  type SharePointStatus,
  type UpdateUser,
  type User,
  type UserList,
} from '@innovo/contracts';
import type { SessionApi } from '../api-client';
import { devToolsEnabled } from '../config';
import { HttpBase, enc } from './http-base';

/** Health, configuration, the current user and the mock-only helpers. */
export abstract class SessionHttp extends HttpBase implements SessionApi {
  health(): Promise<HealthResponse> {
    return this.transport.json('GET', '/health', HealthResponseSchema);
  }

  getAppConfig(): Promise<AppConfig> {
    return this.transport.json('GET', '/app-config', AppConfigSchema);
  }

  getMe(): Promise<Me> {
    return this.transport.json('GET', '/me', MeSchema);
  }

  listUsers(): Promise<UserList> {
    return this.transport.json('GET', '/users', UserListSchema);
  }

  createUser(input: CreateUser): Promise<CreatedUser> {
    return this.transport.json('POST', '/users', CreatedUserSchema, { json: input });
  }

  updateUser(userId: string, input: UpdateUser): Promise<User> {
    return this.transport.json('PATCH', `/users/${enc(userId)}`, UserSchema, { json: input });
  }

  resetUserPassword(userId: string): Promise<ResetPasswordResponse> {
    return this.transport.json(
      'POST',
      `/users/${enc(userId)}/reset-password`,
      ResetPasswordResponseSchema,
    );
  }

  getSharePointStatus(): Promise<SharePointStatus> {
    return this.transport.json('GET', '/integrations/sharepoint', SharePointStatusSchema);
  }

  startSharePointSignIn(): Promise<SharePointDeviceCode> {
    return this.transport.json(
      'POST',
      '/integrations/sharepoint/sign-in',
      SharePointSignInResponseSchema,
    );
  }

  pollSharePoint(): Promise<SharePointPollResponse> {
    return this.transport.json(
      'POST',
      '/integrations/sharepoint/poll',
      SharePointPollResponseSchema,
    );
  }

  login(input: Login): Promise<Me> {
    return this.transport.json('POST', '/auth/login', MeSchema, { json: input });
  }

  logout(): Promise<void> {
    return this.transport.empty('POST', '/auth/logout');
  }

  changePassword(input: ChangePassword): Promise<void> {
    return this.transport.empty('POST', '/auth/change-password', { json: input });
  }

  demoAccounts(): Promise<DemoAccount[]> {
    // No request (and no 404) when the demo helpers are off: production builds and live mode. The literal live check
    // lets the bundler drop the request from a live build (D58); devToolsEnabled() covers production mock builds.
    if (process.env.NEXT_PUBLIC_API_MODE === 'live' || !devToolsEnabled()) return Promise.resolve([]);
    return this.transport.json('GET', '/dev/demo-accounts', DemoAccountListSchema);
  }

  setDemoConfig(input: DemoConfig): Promise<AppConfig> {
    return this.transport.json('POST', '/dev/config', AppConfigSchema, { json: input });
  }

  resetDemoData(): Promise<ResetDemoResponse> {
    return this.transport.json('POST', '/dev/reset-demo-data', ResetDemoResponseSchema);
  }
}
