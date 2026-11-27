import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { FieldProblem, ProblemCode } from '@innovo/contracts';
import type { Response } from 'express';
import { ProblemException, toProblem } from '../../../common';
import { InvalidProjectCodeError, ProjectsError, UnknownUsersError } from '../domain';

const PROBLEM_OF: Readonly<Record<string, ProblemCode>> = {
  PROJECT_NOT_FOUND: 'NOT_FOUND',
  PROJECT_ALREADY_APPROVED: 'CONFLICT',
  PROJECT_STATUS_CHANGE_NOT_ALLOWED: 'CONFLICT',
  PROJECT_CODE_TAKEN: 'PROJECT_CODE_TAKEN',
  INVALID_PROJECT_CODE: 'VALIDATION_FAILED',
  UNKNOWN_USERS: 'VALIDATION_FAILED',
};

const fieldsOf = (error: ProjectsError): FieldProblem[] =>
  error instanceof InvalidProjectCodeError
    ? [{ path: 'code', message: error.message, code: error.code }]
    : error instanceof UnknownUsersError
    ? [{ path: 'userIds', message: error.message, code: error.code }]
    : [];

/** Turns project business errors into problem+json (the same body shape as every other error). */
@Catch(ProjectsError)
export class ProjectsErrorFilter implements ExceptionFilter {
  catch(error: ProjectsError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { body } = toProblem(
      new ProblemException(PROBLEM_OF[error.code] ?? 'INTERNAL', error.message, fieldsOf(error)),
    );
    if (response.headersSent) return;
    response.status(body.status).type('application/problem+json').send(body);
  }
}
