import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { ProblemCode } from '@innovo/contracts';
import type { Response } from 'express';
import { ProblemException, toProblem } from '../../../common';
import { ProjectAdminError } from '../domain';

const PROBLEM_OF: Readonly<Record<string, ProblemCode>> = {
  PROJECT_NOT_FOUND: 'NOT_FOUND',
  PROJECT_BUSY: 'PROJECT_BUSY',
};

/** Turns project-admin business errors into problem+json (the same body shape as every other error). */
@Catch(ProjectAdminError)
export class ProjectAdminErrorFilter implements ExceptionFilter {
  catch(error: ProjectAdminError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { body } = toProblem(new ProblemException(PROBLEM_OF[error.code] ?? 'INTERNAL', error.message, []));
    if (response.headersSent) return;
    response.status(body.status).type('application/problem+json').send(body);
  }
}
