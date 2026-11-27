import { LegacyUploadFieldsSchema, UnifiedUploadFieldsSchema, type LegacyUploadFields, type UnifiedUploadFields } from '@innovo/contracts';
import { ProblemException } from '../../../common';

/**
 * Multer options of the log uploads. Limits (security review L6): one file and at most the three tiny text fields of the
 * legacy upload (logType, profileId, replacesFileId); breaking one is a 400 naming the limit, a big file a 422 TOO_LARGE.
 * `defParamCharset` (penetration test F4): browsers send the file name as raw UTF-8; multer's default (latin1) stored a name such as
 * "Übersicht – i901.xlsx" garbled.
 */
export function logUploadOptions(uploadMaxBytes: number) {
  return {
    limits: { fileSize: uploadMaxBytes, files: 1, fields: 3, fieldSize: 200, fieldNameSize: 50, parts: 4 },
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

type Fields = Record<string, unknown> | undefined;

const nonEmpty = (fields: Fields): Record<string, unknown> =>
  Object.fromEntries(Object.entries(fields ?? {}).filter(([, v]) => v !== '' && v !== undefined));

const invalid = (error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] }): ProblemException =>
  new ProblemException(
    'VALIDATION_FAILED',
    undefined,
    error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
  );

export function unifiedFields(fields: Fields): UnifiedUploadFields {
  const parsed = UnifiedUploadFieldsSchema.safeParse(nonEmpty(fields));
  if (!parsed.success) throw invalid(parsed.error);
  return parsed.data;
}

export function legacyFields(fields: Fields): LegacyUploadFields {
  const raw = nonEmpty(fields);
  const parsed = LegacyUploadFieldsSchema.safeParse(raw);
  if (!parsed.success) throw invalid(parsed.error);
  return parsed.data;
}
