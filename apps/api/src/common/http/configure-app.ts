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
    if (options.cookieSecure)
      response.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
    next();
  };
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
  const trust = options.trustProxy ?? false;
  if (trust !== false) express.set('trust proxy', typeof trust === 'number' ? trust : [...trust]);
  express.setGlobalPrefix('api');
  express.use(
    requestLogging(logger),
    securityHeaders(options),
    loginRateLimit(options.loginRateLimitPerIp ?? DEFAULT_LOGIN_RATE_LIMIT, logger),
  );
  express.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  if (options.docsEnabled) mountDocs(express.getHttpAdapter().getInstance(), version);
}
