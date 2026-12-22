import { Readable } from 'node:stream';
import { MAX_IMPORT_BYTES } from '@innovo/importer';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { lastValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { logUploadOptions } from './upload-fields';

/** penetration test F4: a log file name is kept as the browser sent it (raw UTF-8 in the multipart header), not read as latin1. */

const BOUNDARY = 'innovo-test-boundary';

/** A multipart request with one `file` part whose name is written as raw UTF-8 bytes, as browsers do. */
function multipartRequest(fileName: string): Readable & { headers: Record<string, string>; file?: { originalname: string } } {
  const body = Buffer.concat([
    Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\n`, 'utf8'),
    Buffer.from('Content-Type: application/octet-stream\r\n\r\nbytes\r\n', 'utf8'),
    Buffer.from(`--${BOUNDARY}--\r\n`, 'utf8'),
  ]);
  return Object.assign(Readable.from([body]), {
    headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}`, 'content-length': String(body.length) },
  });
}

async function uploadedName(fileName: string): Promise<string | undefined> {
  const Interceptor = FileInterceptor('file');
  const interceptor = new Interceptor(logUploadOptions(1024 * 1024));
  const req = multipartRequest(fileName);
  const context = { switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({}) }) } as unknown as ExecutionContext;
  const next: CallHandler = { handle: () => of(null) };
  await lastValueFrom(await interceptor.intercept(context, next));
  return req.file?.originalname;
}

describe('logUploadOptions', () => {
  it('keeps a non-ASCII file name as sent (UTF-8), e.g. "Übersicht – i901.xlsx"', async () => {
    expect(await uploadedName('Übersicht – i901.xlsx')).toBe('Übersicht – i901.xlsx');
    expect(await uploadedName('plain_i901.xlsx')).toBe('plain_i901.xlsx');
  });

  it('keeps the multipart limits of the log uploads', () => {
    expect(logUploadOptions(5).limits).toEqual({ fileSize: 5, files: 1, fields: 3, fieldSize: 200, fieldNameSize: 50, parts: 4 });
  });

  it('never buffers more of a log than the importer accepts, whatever the general upload limit', () => {
    expect(logUploadOptions(50 * 1024 * 1024).limits.fileSize).toBe(MAX_IMPORT_BYTES + 1);
  });
});
