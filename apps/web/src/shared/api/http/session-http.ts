import {
  AppConfigSchema,
  CreatedUserSchema,
  HealthResponseSchema,
  MeSchema,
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
  type HealthResponse,
  type Login,
  type Me,
  type ResetPasswordResponse,
  type SharePointDeviceCode,
  type SharePointPollResponse,
  type SharePointStatus,
  type UpdateUser,
  type User,
  type UserList,
} from '@innovo/contracts';
import type { SessionApi } from '../api-client';
import { HttpBase, enc } from './http-base';

/** Health, configuration, accounts and the current user. */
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
}
