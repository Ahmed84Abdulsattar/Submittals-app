import { DomainError } from '@innovo/domain';
import type { ProblemCode } from '@innovo/contracts';
import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { catchError, throwError, type Observable } from 'rxjs';
import { ProblemException } from '../../../common';
import { AttachmentContentRefusedError } from '../domain/errors';

/** Domain error `code` of `files` to its problem. A code not listed is a 400 (the request broke a rule of the upload). */
const PROBLEMS: Readonly<Record<string, ProblemCode>> = {
  SUBMITTAL_NOT_FOUND: 'NOT_FOUND',
  ATTACHMENT_NOT_FOUND: 'NOT_FOUND',
  ATTACHMENT_DELETE_NOT_ALLOWED: 'FORBIDDEN',
  // M3: the bytes are not the type of the name, carry macros or are not plain text.
  ATTACHMENT_CONTENT_REFUSED: 'UNSUPPORTED_MEDIA_TYPE',
};

/** The rule id of a refusal on the `file` field: the content check names its reason (CONTENT_MISMATCH, MACRO_ENABLED...). */
const ruleOf = (error: DomainError): string =>
  error instanceof AttachmentContentRefusedError ? error.reason : error.code;

/** Turns the typed domain errors of `files` into problem+json; everything else passes on to the global filter. */
@Injectable()
export class FilesErrorInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) =>
        throwError(() => {
          if (!(error instanceof DomainError)) return error;
          const problem = PROBLEMS[error.code] ?? 'VALIDATION_FAILED';
          const onFile = problem === 'VALIDATION_FAILED' || problem === 'UNSUPPORTED_MEDIA_TYPE';
          const errors = onFile ? [{ path: 'file', message: error.message, code: ruleOf(error) }] : undefined;
          return new ProblemException(problem, error.message, errors);
        }),
      ),
    );
  }
}
