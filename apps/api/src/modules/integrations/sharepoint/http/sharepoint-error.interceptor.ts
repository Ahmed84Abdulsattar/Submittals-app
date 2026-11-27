import { DomainError } from '@innovo/domain';
import type { ProblemCode } from '@innovo/contracts';
import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { catchError, throwError, type Observable } from 'rxjs';
import { ProblemException } from '../../../../common';

/** Domain error `code` of the SharePoint integration to its problem (a Graph failure is a server-side fault). */
const PROBLEMS: Readonly<Record<string, ProblemCode>> = {
  SHAREPOINT_DISABLED: 'CONFLICT',
  SHAREPOINT_SIGN_IN_REQUIRED: 'CONFLICT',
  SHAREPOINT_SIGN_IN_NOT_REQUIRED: 'CONFLICT',
  SHAREPOINT_TOKEN_UNREADABLE: 'CONFLICT',
  WATCHED_FOLDER_NOT_FOUND: 'CONFLICT',
  GRAPH_REQUEST_FAILED: 'INTERNAL',
};

/** Turns the typed errors of `integrations/sharepoint` into problem+json; everything else passes on. */
@Injectable()
export class SharePointErrorInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) =>
        throwError(() => {
          if (!(error instanceof DomainError)) return error;
          const problem = PROBLEMS[error.code] ?? 'VALIDATION_FAILED';
          return new ProblemException(problem, error.message, [{ path: '', message: error.message, code: error.code }]);
        }),
      ),
    );
  }
}
