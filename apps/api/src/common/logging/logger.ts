import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import pino, { type DestinationStream, type Logger } from 'pino';
import { actorContext } from '../../platform/actor-context';
import type { CommonOptions } from '../options';

export const LOGGER = Symbol('LOGGER');

/** Fields that must never reach a log line (ADR-0013: passwords are never logged; D58: no tokens or secrets). */
const REDACT = [
  'req.headers.cookie',
  'req.headers.authorization',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.temporaryPassword',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.clientSecret',
  '*.connectionString',
  '*.sessionSecret',
];
/** Production also keeps personal data out of the logs (e-mail addresses of mail recipients and sign-ins). */
const REDACT_PERSONAL = ['to', 'email', '*.email', '*.to'];

/**
 * JSON lines on stdout (Container Apps / Log Analytics, docker logs); secrets always and personal data in production
 * redacted. Every line written inside a request or a job carries its request id, or its job name and id.
 */
export function createLogger(
  options: Pick<CommonOptions, 'logLevel'> & Partial<Pick<CommonOptions, 'nodeEnv'>>,
  destination?: DestinationStream,
): Logger {
  const paths = options.nodeEnv === 'production' ? [...REDACT, ...REDACT_PERSONAL] : REDACT;
  const settings = {
    level: options.logLevel,
    redact: { paths, censor: '[redacted]' },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label: string) => ({ level: label }) },
    mixin: () => ({ ...actorContext.trace() }),
  };
  return destination === undefined ? pino(settings) : pino(settings, destination);
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

/** A client-supplied id is kept only when it looks harmless; otherwise a fresh UUID. */
export function requestIdOf(header: string | undefined): string {
  return header !== undefined && REQUEST_ID_PATTERN.test(header) ? header : randomUUID();
}

/** Gives every request an id (`x-request-id` in and out) and logs one line per request when it finishes. */
export function requestLogging(logger: Logger) {
  return (request: Request, response: Response, next: NextFunction): void => {
    const started = process.hrtime.bigint();
    request.id = requestIdOf(request.header('x-request-id'));
    response.setHeader('x-request-id', request.id);
    response.on('finish', () => {
      const durationMs = Number((process.hrtime.bigint() - started) / 1_000_000n);
      logger.info(
        {
          requestId: request.id,
          method: request.method,
          // Path only: the query string can hold search text.
          path: request.path,
          status: response.statusCode,
          durationMs,
          userId: request.auth?.user.id,
        },
        'request',
      );
    });
    next();
  };
}
