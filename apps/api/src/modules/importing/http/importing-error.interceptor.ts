import { DomainError } from '@innovo/domain';
import type { ProblemCode } from '@innovo/contracts';
import {
  Injectable,
  PayloadTooLargeException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { catchError, throwError, type Observable } from 'rxjs';
import { ProblemException } from '../../../common';
import { ImportFileRejectedError, WorkbookReaderBusyError } from '../domain/errors';

/** Domain error `code` of `importing` to its problem. A code not listed is a 400 (the request broke a rule). */
const PROBLEMS: Readonly<Record<string, ProblemCode>> = {
  SYNC_RUN_NOT_FOUND: 'NOT_FOUND',
  PROJECT_NOT_FOUND: 'NOT_FOUND',
  SYNC_RUN_NOT_HELD: 'CONFLICT',
  SYNC_IN_PROGRESS: 'SYNC_IN_PROGRESS',
  NO_SOURCE_FILE: 'CONFLICT',
  SOURCE_COPY_MISSING: 'CONFLICT',
  LEGACY_UPLOAD_REFUSED: 'CONFLICT',
  NOT_PERMITTED: 'FORBIDDEN',
  LEGACY_UPLOAD_NOT_FOUND: 'NOT_FOUND',
  NEW_PROJECT_NEEDS_ADMIN: 'FORBIDDEN',
  UPLOAD_EXPIRED: 'UPLOAD_EXPIRED',
  PROJECT_CODE_PLACEHOLDER: 'PROJECT_CODE_PLACEHOLDER',
  IMPORT_UNDO_NOT_POSSIBLE: 'IMPORT_UNDO_NOT_POSSIBLE',
  FILE_NOT_DELETABLE: 'FILE_NOT_DELETABLE',
  FILE_ACTION_NOT_ALLOWED: 'FILE_ACTION_NOT_ALLOWED',
  PROJECT_ARCHIVED: 'CONFLICT',
  REVIEW_ROW_NOT_FOUND: 'NOT_FOUND',
  SOURCE_FILE_NOT_FOUND: 'NOT_FOUND',
  IMPORT_FILE_REJECTED: 'IMPORT_FILE_INVALID',
  // L7: every workbook reader thread is busy and the queue is full; Retry-After says when to try again.
  WORKBOOK_READER_BUSY: 'TOO_MANY_REQUESTS',
};

/** The field path of the rules that point at one input (contracts FieldProblem.path). */
const FIELD_OF: Readonly<Record<string, string>> = { LEGACY_PROFILE_LOG_MISMATCH: 'logType', LEGACY_AS_BUILT: 'logType', LEGACY_MAPPING_INVALID: 'columns', PROJECT_NAME_REQUIRED: 'projectName' };

function toProblem(error: DomainError): ProblemException {
  const problem = PROBLEMS[error.code] ?? 'VALIDATION_FAILED';
  const path = FIELD_OF[error.code];
  if (error instanceof ImportFileRejectedError) {
    return new ProblemException(problem, error.message, [{ path: 'file', message: error.message, code: error.rejectionCode }]);
  }
  // Every refusal names its rule (never a bare 409 / 400): the UI shows the message and branches on the code.
  return new ProblemException(problem, error.message, [{ path: path ?? '', message: error.message, code: error.code }]);
}

/** Turns the typed errors of `importing` (and an oversized upload) into problem+json; everything else passes on. */
@Injectable()
export class ImportingErrorInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) =>
        throwError(() => {
          if (error instanceof WorkbookReaderBusyError) {
            context.switchToHttp().getResponse<Response>().setHeader('Retry-After', String(error.retryAfterSeconds));
          }
          if (error instanceof DomainError) return toProblem(error);
          if (error instanceof PayloadTooLargeException) {
            const message = 'The file is larger than the upload limit.';
            return new ProblemException('IMPORT_FILE_INVALID', message, [{ path: 'file', message, code: 'TOO_LARGE' }]);
          }
          return error;
        }),
      ),
    );
  }
}
