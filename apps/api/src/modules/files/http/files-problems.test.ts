import { describe, expect, it } from 'vitest';
import { DomainProblems, toProblem } from '../../../common';
import {
  AttachmentContentRefusedError,
  AttachmentDeleteNotAllowedError,
  AttachmentInfectedError,
  AttachmentNotCleanError,
  AttachmentTypeNotAllowedError,
  MalwareScanUnavailableError,
} from '../domain/errors';
import { FILES_PROBLEMS } from './files-problems';

const problem = (error: Error) => toProblem(error, new DomainProblems([FILES_PROBLEMS]));
const answer = (error: Error) => problem(error).body;

describe('FILES_PROBLEMS', () => {
  it('answers refused content with 415 naming the reason on the file part', () => {
    expect(answer(new AttachmentContentRefusedError('a.docm', 'MACRO_ENABLED'))).toMatchObject({
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      errors: [{ path: 'file', code: 'MACRO_ENABLED' }],
    });
  });

  it('points the other upload refusals at the file part (400) and answers a foreign delete with 403', () => {
    expect(answer(new AttachmentTypeNotAllowedError('x.exe'))).toMatchObject({ status: 400, errors: [{ path: 'file', code: 'ATTACHMENT_TYPE_NOT_ALLOWED' }] });
    expect(answer(new AttachmentDeleteNotAllowedError())).toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('answers the malware scan: infected 415 MALWARE_FOUND, not clean 403, no scanner 503 with Retry-After', () => {
    expect(answer(new AttachmentInfectedError('a.pdf'))).toMatchObject({ status: 415, errors: [{ path: 'file', code: 'MALWARE_FOUND' }] });
    expect(answer(new AttachmentNotCleanError('id'))).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    const busy = problem(new MalwareScanUnavailableError('connection refused'));
    expect(busy).toMatchObject({ retryAfterSeconds: 60, body: { status: 503, code: 'SERVICE_BUSY' } });
    expect(JSON.stringify(busy.body)).not.toContain('connection refused');
  });
});
