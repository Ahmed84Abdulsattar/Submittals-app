import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UseFilters,
} from '@nestjs/common';
import {
  ChangePasswordSchema,
  LoginSchema,
  type ChangePassword,
  type AppConfig,
  type Login,
  type Me,
} from '@innovo/contracts';
import type { Request, Response } from 'express';
import {
  Auth,
  Authenticated,
  Public,
  SessionCookies,
  ZodBody,
  type RequestAuth,
} from '../../../common';
import {
  ChangePasswordUseCase,
  GetAppConfig,
  GetMe,
  LoginUser,
  LogoutUser,
  type RequestMeta,
} from '../application';
import { IdentityErrorFilter } from './identity-error.filter';

const metaOf = (request: Request): RequestMeta => ({
  ip: request.ip ?? null,
  userAgent: request.header('user-agent') ?? null,
});

/** Sign-in, sign-out, change-password, the caller and the deployment config (ADR-0013). Thin: validate, call, map. */
@Controller()
@UseFilters(IdentityErrorFilter)
export class AuthController {
  constructor(
    @Inject(LoginUser) private readonly loginUser: LoginUser,
    @Inject(LogoutUser) private readonly logoutUser: LogoutUser,
    @Inject(ChangePasswordUseCase) private readonly changePasswordUseCase: ChangePasswordUseCase,
    @Inject(GetMe) private readonly getMe: GetMe,
    @Inject(GetAppConfig) private readonly getAppConfig: GetAppConfig,
    @Inject(SessionCookies) private readonly cookies: SessionCookies,
  ) {}

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  async login(
    @Body(new ZodBody(LoginSchema)) body: Login,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Me> {
    const { me, token } = await this.loginUser.execute(body, metaOf(request));
    this.cookies.issue(response, token);
    return me;
  }

  @Authenticated()
  @Post('auth/logout')
  @HttpCode(204)
  async logout(
    @Auth() auth: RequestAuth,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.logoutUser.execute(auth.sessionId, auth.user.id, metaOf(request));
    this.cookies.clear(response);
  }

  @Authenticated()
  @Post('auth/change-password')
  @HttpCode(204)
  async changePassword(
    @Auth() auth: RequestAuth,
    @Body(new ZodBody(ChangePasswordSchema)) body: ChangePassword,
    @Req() request: Request,
  ): Promise<void> {
    await this.changePasswordUseCase.execute(auth.user.id, auth.sessionId, body, metaOf(request));
  }

  @Authenticated()
  @Get('me')
  me(@Auth() auth: RequestAuth): Promise<Me> {
    return this.getMe.execute(auth.user.id);
  }

  @Authenticated()
  @Get('app-config')
  appConfig(): AppConfig {
    return this.getAppConfig.execute();
  }
}
