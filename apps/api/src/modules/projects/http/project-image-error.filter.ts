import { DOMAIN_ERROR_PROBLEM, MAX_PROJECT_IMAGE_BYTES, type FieldProblem } from '@innovo/contracts';
import { Catch, PayloadTooLargeException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { ProblemException, toProblem } from '../../../common';
import { ProjectImageTooLargeError, ProjectsError } from '../domain';

/** Refusals of the upload itself point at the `file` part; the rest (not found) at nothing. */
const FILE_RULES: readonly string[] = [
  'PROJECT_IMAGE_FILE_MISSING',
  'PROJECT_IMAGE_TOO_LARGE',
  'PROJECT_IMAGE_TYPE_NOT_ALLOWED',
  'PROJECT_IMAGE_UNREADABLE',
  'PROJECT_IMAGE_TOO_MANY_PIXELS',
];

/**
 * problem+json for the photo routes, with the status the contract gives each rule (413 / 415 / 422 / 400 / 404) and
 * `errors[0].code` = the rule. Multer stops a body far above the limit itself (Nest's 413): same answer as ours.
 */
@Catch(ProjectsError, PayloadTooLargeException)
export class ProjectImageErrorFilter implements ExceptionFilter {
  catch(caught: ProjectsError | PayloadTooLargeException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const error = caught instanceof ProjectsError ? caught : new ProjectImageTooLargeError(MAX_PROJECT_IMAGE_BYTES);
    const fields: FieldProblem[] = FILE_RULES.includes(error.code)
      ? [{ path: 'file', message: error.message, code: error.code }]
      : [];
    const problem = new ProblemException(DOMAIN_ERROR_PROBLEM[error.code] ?? 'INTERNAL', error.message, fields);
    const { body } = toProblem(problem);
    if (response.headersSent) return;
    response.status(body.status).type('application/problem+json').send(body);
  }
}
