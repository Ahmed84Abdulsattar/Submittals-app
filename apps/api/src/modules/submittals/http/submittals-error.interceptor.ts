import type { ProblemCode } from '@innovo/contracts';
import { DomainError } from '@innovo/domain';
import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { catchError, throwError, type Observable } from 'rxjs';
import { ProblemException } from '../../../common';

/**
 * Domain error `code` of `submittals` to its problem. Errors of @innovo/domain (field not correctable, reason required,
 * invalid value, wrong correction state) are not listed: the global filter maps them with the contracts' table.
 */
const PROBLEMS: Readonly<Record<string, ProblemCode>> = {
  SUBMITTAL_NOT_FOUND: 'NOT_FOUND',
  CORRECTION_NOT_FOUND: 'NOT_FOUND',
  PROJECT_NOT_FOUND: 'NOT_FOUND',
  LOG_EDITS_DISABLED: 'LOG_EDITS_DISABLED',
  CORRECTION_FIELD_IN_CONFLICT: 'CONFLICT',
  ROW_NOT_CORRECTABLE: 'CONFLICT',
  SYNC_IN_PROGRESS: 'SYNC_IN_PROGRESS',
  REGISTER_INDEX_BUSY: 'SERVICE_BUSY',
};

/** Seconds a client waits before it asks again after SERVICE_BUSY (as the portfolio gate answers, D68). */
const BUSY_RETRY_AFTER_SECONDS = 5;

function toProblem(error: DomainError, code: ProblemCode): ProblemException {
  if (code === 'SERVICE_BUSY')
    return new ProblemException(code, error.message, [{ path: '', message: error.message, code: 'SERVER_BUSY' }]);
  return code === 'CONFLICT'
    ? new ProblemException(code, error.message, [{ path: '', message: error.message, code: error.code }])
    : new ProblemException(code, error.message);
}

/** Turns the typed domain errors of `submittals` into problem+json; everything else passes on to the global filter. */
@Injectable()
export class SubmittalsErrorInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) =>
        throwError(() => {
          const code = error instanceof DomainError ? PROBLEMS[error.code] : undefined;
          if (!(error instanceof DomainError) || code === undefined) return error;
          if (code === 'SERVICE_BUSY')
            context.switchToHttp().getResponse<Response>().setHeader('Retry-After', String(BUSY_RETRY_AFTER_SECONDS));
          return toProblem(error, code);
        }),
      ),
    );
  }
}
