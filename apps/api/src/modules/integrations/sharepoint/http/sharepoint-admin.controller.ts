import { Controller, Get, HttpCode, Inject, Post, UseInterceptors } from '@nestjs/common';
import type { SharePointPollResponse } from '@innovo/contracts';
import { RequirePermission } from '../../../../common';
import { CheckSharePointConnection, type SharePointCheckReport } from '../application/check-connection.use-case';
import { SharePointAdmin } from '../application/sharepoint-admin.use-case';
import { SharePointErrorInterceptor } from './sharepoint-error.interceptor';

/**
 * Admin-only endpoints of the SharePoint integration (ADR-0008). Not part of the public contract set (the web app has
 * no screen for them yet); permission `users:manage` = the admin role. No endpoint ever returns a token or secret.
 */
@Controller('integrations/sharepoint')
@UseInterceptors(SharePointErrorInterceptor)
export class SharePointAdminController {
  constructor(
    @Inject(SharePointAdmin) private readonly admin: SharePointAdmin,
    @Inject(CheckSharePointConnection) private readonly checkConnection: CheckSharePointConnection,
  ) {}

  @Get()
  @RequirePermission('users:manage')
  status() {
    return this.admin.status();
  }

  /** Delegated mode: starts the device-code sign-in; the answer carries the code the admin types at Microsoft. */
  @Post('sign-in')
  @HttpCode(201)
  @RequirePermission('users:manage')
  signIn() {
    return this.admin.startSignIn();
  }

  /** Go-live check (D58): token, site, library and the three folders with file counts; 200 with the report either way. */
  @Post('check')
  @HttpCode(200)
  @RequirePermission('users:manage')
  check(): Promise<SharePointCheckReport> {
    return this.checkConnection.execute();
  }

  @Post('poll')
  @HttpCode(202)
  @RequirePermission('users:manage')
  async poll(): Promise<SharePointPollResponse> {
    await this.admin.pollNow();
    return { status: 'accepted' };
  }
}
