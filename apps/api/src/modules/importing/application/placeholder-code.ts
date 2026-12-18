import { isPlaceholderProjectCode } from '@innovo/domain';
import { PlaceholderProjectCodeError } from '../domain/errors';
import type { ParsedFile } from './parse-file';
import type { FileWrite } from './ports';

/**
 * The template's example code (iXXX) is never a project. Who uploads such a file is told so (D30); one from SharePoint is
 * refused like an unreadable file, so it is kept for the admins to see.
 */
export function refusePlaceholderCode(parsed: ParsedFile, origin: FileWrite['origin']): ParsedFile {
  const code = parsed.project?.code ?? null;
  if (code === null || !isPlaceholderProjectCode(code)) return parsed;
  if (origin !== 'SHAREPOINT') throw new PlaceholderProjectCodeError(code);
  if (parsed.rejection !== null) return parsed;
  const message = `The Project Code cell still holds the example code (${code}). Enter the project's real code and save the file.`;
  return { ...parsed, rejection: { code: 'PROJECT_CODE_MISSING', message } };
}
