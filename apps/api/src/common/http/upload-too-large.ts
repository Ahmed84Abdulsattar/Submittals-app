import type { DomainError } from '@innovo/domain';
import {
  PayloadTooLargeException,
  UseInterceptors,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { catchError, throwError, type Observable } from 'rxjs';

/** Turns the upload parser's "file too large" into the route's own domain error (answered by the problem filter). */
export class UploadTooLargeInterceptor implements NestInterceptor {
  constructor(private readonly toError: () => DomainError) {}

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) =>
        throwError(() => (error instanceof PayloadTooLargeException ? this.toError() : error)),
      ),
    );
  }
}

/**
 * On a class (outside the method's FileInterceptor): an upload over the route's size limit is answered as `toError()`,
 * so a file the parser stops early gets the same answer as one the use case refuses.
 */
export const UploadTooLarge = (toError: () => DomainError): MethodDecorator & ClassDecorator =>
  UseInterceptors(new UploadTooLargeInterceptor(toError));
