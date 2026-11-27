import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  UseFilters,
} from '@nestjs/common';
import {
  CreateUserSchema,
  UpdateUserSchema,
  type CreatedUser,
  type ResetPasswordResponse,
  type UpdateUser,
  type User,
  type UserList,
} from '@innovo/contracts';
import { Auth, RequirePermission, ZodBody, type RequestAuth } from '../../../common';
import {
  CreateUserUseCase,
  ListUsers,
  ResetUserPassword,
  UpdateUserUseCase,
} from '../application';
import { IdentityErrorFilter } from './identity-error.filter';

type CreateUserInput = Parameters<CreateUserUseCase['execute']>[0];

/** Admin user management (permission `users:manage`). */
@Controller('users')
@UseFilters(IdentityErrorFilter)
export class UsersController {
  constructor(
    @Inject(ListUsers) private readonly listUsers: ListUsers,
    @Inject(CreateUserUseCase) private readonly createUser: CreateUserUseCase,
    @Inject(UpdateUserUseCase) private readonly updateUser: UpdateUserUseCase,
    @Inject(ResetUserPassword) private readonly resetPassword: ResetUserPassword,
  ) {}

  @RequirePermission('users:manage')
  @Get()
  list(): Promise<UserList> {
    return this.listUsers.execute();
  }

  @RequirePermission('users:manage')
  @Post()
  create(
    @Auth() auth: RequestAuth,
    @Body(new ZodBody(CreateUserSchema)) body: CreateUserInput,
  ): Promise<CreatedUser> {
    return this.createUser.execute(body, auth.user.id);
  }

  @RequirePermission('users:manage')
  @Patch(':userId')
  update(
    @Auth() auth: RequestAuth,
    @Param('userId') userId: string,
    @Body(new ZodBody(UpdateUserSchema)) body: UpdateUser,
  ): Promise<User> {
    return this.updateUser.execute(userId, body, auth.user.id);
  }

  @RequirePermission('users:manage')
  @Post(':userId/reset-password')
  @HttpCode(200)
  reset(@Auth() auth: RequestAuth, @Param('userId') userId: string): Promise<ResetPasswordResponse> {
    return this.resetPassword.execute(userId, auth.user.id);
  }
}
