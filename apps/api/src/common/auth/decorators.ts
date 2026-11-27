import {
  SetMetadata,
  createParamDecorator,
  type CustomDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { EndpointAccess, Permission } from '@innovo/contracts';
import type { Request } from 'express';
import { unauthenticated } from '../problem/problem.exception';
import type { RequestAuth } from './request-auth';

export const ACCESS_KEY = 'innovo:access';

/** No session needed (login, health). */
export const Public = (): CustomDecorator =>
  SetMetadata(ACCESS_KEY, 'public' satisfies EndpointAccess);

/** Any signed-in user, even one who must still change the temporary password (me, logout, change-password). */
export const Authenticated = (): CustomDecorator =>
  SetMetadata(ACCESS_KEY, 'session' satisfies EndpointAccess);

/**
 * The one permission the route needs. A route with none of `@Public()`, `@Authenticated()` or this decorator is
 * refused (fail closed), so forgetting it can never open a route.
 */
export const RequirePermission = (permission: Permission): CustomDecorator =>
  SetMetadata(ACCESS_KEY, permission);

/** The caller and project scope the guard attached to the request. */
export const Auth = createParamDecorator((_: unknown, context: ExecutionContext): RequestAuth => {
  const auth = context.switchToHttp().getRequest<Request>().auth;
  if (auth === undefined) throw unauthenticated();
  return auth;
});
