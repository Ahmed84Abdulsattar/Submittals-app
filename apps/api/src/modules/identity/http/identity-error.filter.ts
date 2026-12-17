import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import {
  PasswordRuleIdSchema,
  type FieldProblem,
  type ProblemCode,
  type ProblemDetails,
} from '@innovo/contracts';
import type { Response } from 'express';
import { ProblemException, toProblem } from '../../../common';
import {
  EmailDomainNotAllowedError,
  IdentityError,
  OwnAccountError,
  PasswordTooWeakError,
  UnknownProjectsError,
} from '../domain';

/** Problem code of each identity business error (the status comes from the shared `PROBLEM_STATUS`). */
const PROBLEM_OF: Readonly<Record<string, ProblemCode>> = {
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  EMAIL_DOMAIN_NOT_ALLOWED: 'EMAIL_DOMAIN_NOT_ALLOWED',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  LAST_ADMIN: 'CONFLICT',
  OWN_ACCOUNT: 'CONFLICT',
  USER_NOT_FOUND: 'NOT_FOUND',
  UNKNOWN_PROJECTS: 'VALIDATION_FAILED',
  PASSWORD_TOO_WEAK: 'PASSWORD_TOO_WEAK',
};

function fieldsOf(error: IdentityError): FieldProblem[] {
  const field = (path: string): FieldProblem[] => [
    { path, message: error.message, code: error.code },
  ];
  if (error instanceof EmailDomainNotAllowedError) return field('email');
  if (error instanceof UnknownProjectsError) return field('projectIds');
  if (error instanceof PasswordTooWeakError) return field('newPassword');
  if (error instanceof OwnAccountError) return field(error.change);
  return [];
}

/** Turns identity business errors into problem+json (the same body shape as every other error). */
@Catch(IdentityError)
export class IdentityErrorFilter implements ExceptionFilter {
  catch(error: IdentityError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { body: problem } = toProblem(
      new ProblemException(PROBLEM_OF[error.code] ?? 'INTERNAL', error.message, fieldsOf(error)),
    );
    const body: ProblemDetails =
      error instanceof PasswordTooWeakError
        ? { ...problem, failedRules: PasswordRuleIdSchema.array().parse(error.failedRules) }
        : problem;
    if (response.headersSent) return;
    response.status(body.status).type('application/problem+json').send(body);
  }
}
