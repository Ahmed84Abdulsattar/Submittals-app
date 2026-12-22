import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { DEFAULT_LOGIN_RATE_LIMIT, loginRateLimit } from '../auth/login-rate-limit';
import { requestLogging } from '../logging/logger';
import type { CommonOptions } from '../options';
import { mountDocs } from './docs';

/** Largest JSON body; uploads go through multipart handlers with their own (file) limits. */
export const JSON_BODY_LIMIT = '1mb';

function securityHeaders(options: CommonOptions) {
  return (_request: Request, response: Response, next: NextFunction): void => {
    response.setHeader('x-content-type-options', 'nosniff');
    response.setHeader('x-frame-options', 'DENY');
    response.setHeader('referrer-policy', 'no-referrer');
    response.setHeader('cross-origin-resource-policy', 'same-origin');
    response.setHeader('cross-origin-opener-policy', 'same-origin');
    response.setHeader('origin-agent-cluster', '?1');
    response.setHeader('x-dns-prefetch-control', 'off');
    response.setHeader('x-permitted-cross-domain-policies', 'none');
    response.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    // The API serves JSON and files only; the docs route overrides this with its own policy.
    response.setHeader('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
    response.setHeader('cache-control', 'no-store');
    if (options.auth.cookieSecure)
      response.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
    next();
  };
}

/** The application router as Express 5 keeps it (created with the app; it reads `caseSensitive` when a route is added). */
interface AppRouter {
  caseSensitive?: boolean;
}

/**
 * /api/auth/LOGIN must not reach the /api/auth/login handler: one spelling per route, so path checks such as the sign-in
 * rate limit cannot be dodged. The Nest adapter has already created the router, which ignores a later
 * `case sensitive routing` setting; the flag is set on the router too, before the routes are registered (on init).
 */
function caseSensitiveRoutes(express: NestExpressApplication): void {
  express.set('case sensitive routing', true);
  const router = (express.getHttpAdapter().getInstance() as { router?: AppRouter }).router;
  if (router !== undefined) router.caseSensitive = true;
}

/**
 * A request whose whole body has not arrived after this long is cut off (Node's default is 5 minutes). Upload slots are
 * few (`UPLOAD_SLOTS`), so a client that drips its body must not hold one for long; 120 s still carries a 50 MB
 * attachment at about 3.5 Mbit/s.
 */
export const REQUEST_TIMEOUT_MS = 120_000;

/** Sets the request timeout on the Node server of the app (created with the app, before `listen`). */
function limitRequestTime(app: INestApplication): void {
  const server = app.getHttpServer() as Partial<Server> | undefined;
  if (server !== undefined) server.requestTimeout = REQUEST_TIMEOUT_MS;
}

/**
 * Applies the shared HTTP setup to an app: `/api` prefix, request id and logging, security headers, sign-in rate limit,
 * JSON body limit and the OpenAPI docs. Call it from `main.ts` and from every integration test, after the module is created.
 */
export function configureApp(
  app: INestApplication,
  options: CommonOptions,
  logger: Logger,
  version: string,
): void {
  const express = app as NestExpressApplication;
  express.disable('x-powered-by');
  caseSensitiveRoutes(express);
  limitRequestTime(app);
  const trust = options.http.trustProxy ?? false;
  if (trust !== false) express.set('trust proxy', typeof trust === 'number' ? trust : [...trust]);
  express.setGlobalPrefix('api');
  express.use(
    requestLogging(logger),
    securityHeaders(options),
    loginRateLimit(options.auth.loginRateLimitPerIp ?? DEFAULT_LOGIN_RATE_LIMIT, logger),
  );
  express.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  if (options.http.docsEnabled) mountDocs(express.getHttpAdapter().getInstance(), version);
}
