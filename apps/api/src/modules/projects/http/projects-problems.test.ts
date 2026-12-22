import { describe, expect, it } from 'vitest';
import { DomainProblems, toProblem } from '../../../common';
import {
  InvalidProjectCodeError,
  ProjectImageNotFoundError,
  ProjectImageTooLargeError,
  ProjectImageTooManyPixelsError,
  ProjectImageTypeNotAllowedError,
  ProjectImageUnreadableError,
  ProjectNotFoundError,
} from '../domain';
import { PROJECTS_PROBLEMS } from './projects-problems';

const answer = (error: Error) => toProblem(error, new DomainProblems([PROJECTS_PROBLEMS])).body;

describe('PROJECTS_PROBLEMS', () => {
  it('maps the photo upload refusals to 413, 415 and 422 on the file part, a missing photo to 404 (D43)', () => {
    expect(answer(new ProjectImageTooLargeError(1024))).toMatchObject({ status: 413, errors: [{ path: 'file', code: 'PROJECT_IMAGE_TOO_LARGE' }] });
    expect(answer(new ProjectImageTypeNotAllowedError()).status).toBe(415);
    expect(answer(new ProjectImageUnreadableError()).status).toBe(422);
    expect(answer(new ProjectImageTooManyPixelsError(100)).status).toBe(422);
    expect(answer(new ProjectImageNotFoundError('p1'))).toMatchObject({ status: 404, errors: [{ path: '', code: 'PROJECT_IMAGE_NOT_FOUND' }] });
  });

  it('answers an unknown project with 404 and a bad code with 400 on the code field', () => {
    expect(answer(new ProjectNotFoundError('p1')).status).toBe(404);
    expect(answer(new InvalidProjectCodeError('FORMAT', 'Bad code')).errors).toEqual([{ path: 'code', message: 'Bad code', code: 'INVALID_PROJECT_CODE' }]);
  });
});
