import { Catch, Inject, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Logger } from 'pino';
import { LOGGER } from '../logging/logger';
import { DomainProblems } from './domain-problems';
import { toProblem } from './to-problem';

/**
 * The API's single exception filter: every failure answers `application/problem+json` (RFC 7807). Typed business
 * errors are answered from the modules' problem tables (DomainProblems), the same way on every route.
 */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  constructor(
    @Inject(LOGGER) private readonly logger: Logger,
    private readonly problems: DomainProblems,
  ) {}

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const { body, serverFault, retryAfterSeconds } = toProblem(error, this.problems);
    if (serverFault) this.logger.error({ err: error, requestId: request.id }, 'unhandled error');
    if (retryAfterSeconds !== undefined) this.logger.warn({ requestId: request.id, code: body.code }, 'busy: client told to retry');
    if (response.headersSent) return;
    if (retryAfterSeconds !== undefined) response.setHeader('Retry-After', String(retryAfterSeconds));
    response.status(body.status).type('application/problem+json').send(body);
  }
}
