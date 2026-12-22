import { MAX_IMPORT_BYTES } from '@innovo/importer';
import { ProblemException } from '../../../common';

/**
 * Multer options of the log uploads. Limits: one file and at most three tiny text fields (the analyse step sends none);
 * breaking one is a 400 naming the limit, a big file a 422 TOO_LARGE. The file is buffered in memory, so it is cut at
 * the importer's own limit (MAX_IMPORT_BYTES, one byte over so the importer still names it) even when the general upload
 * limit (UPLOAD_MAX_MB, sized for attachments) is higher: a log the importer refuses is never held whole.
 * `defParamCharset` (penetration test F4): browsers send the file name as raw UTF-8; multer's default (latin1) stored a name such as
 * "Übersicht – i901.xlsx" garbled.
 */
export function logUploadOptions(uploadMaxBytes: number) {
  return {
    limits: {
      fileSize: Math.min(uploadMaxBytes, MAX_IMPORT_BYTES + 1),
      files: 1,
      fields: 3,
      fieldSize: 200,
      fieldNameSize: 50,
      parts: 4,
    },
    defParamCharset: 'utf8',
  } as const;
}

/** The part of a multer file the controllers read (memory storage: the bytes are in `buffer`). */
export interface UploadedLogFile {
  readonly originalname: string;
  readonly buffer: Buffer;
}

/** The uploaded workbook, or a 400 on `file`. */
export function requireFile(file: UploadedLogFile | undefined): UploadedLogFile {
  if (file === undefined) {
    throw new ProblemException('VALIDATION_FAILED', 'Attach the log as the "file" field.', [
      { path: 'file', message: 'A file is required.' },
    ]);
  }
  return file;
}
