import { ImportLimitError } from './limits';

/**
 * Macro-enabled workbooks are refused as NOT_XLSX (risk R11, docs/api/contracts-v2-impact.md; penetration test F3): a log is a
 * plain .xlsx. Macros would never run here, but an .xlsm (or an .xlsx carrying a VBA project) is not a log we accept.
 * A workbook is macro-enabled when (a) it has a `vbaProject.bin` part, or (b) `[Content_Types].xml` gives a REAL part a
 * macro type: an `<Override>` with a macroEnabled or VBA project type, or a VBA project `<Default>` for an extension a
 * part of the archive actually has. Other `<Default>` entries are ignored: SheetJS writes
 * `<Default Extension="bin" ContentType="...binary.macroEnabled.main"/>` into EVERY .xlsx, our own exports included.
 */
const VBA_PART = /(^|\/)vbaProject\.bin$/i;
const MACRO_TYPE = /macroEnabled|application\/vnd\.ms-office\.vbaProject/i;
const VBA_TYPE = /application\/vnd\.ms-office\.vbaProject/i;
const CONTENT_TYPES = '[content_types].xml';

export const macroWorkbook = (): ImportLimitError =>
  new ImportLimitError('NOT_XLSX', 'Macro-enabled workbooks (.xlsm) are not accepted; save the log as an .xlsx workbook');

/** True for the VBA project part of a workbook (`xl/vbaProject.bin`, any case, any folder). */
export function isVbaPart(name: string): boolean {
  return VBA_PART.test(name.replace(/\\/g, '/'));
}

const partName = (key: string): string => key.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();

const attribute = (element: string, name: string): string =>
  new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(element)?.[1] ?? '';

const elements = (xml: string, tag: 'Default' | 'Override'): string[] => [...xml.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'gi'))].map((m) => m[0]);

/** True when `[Content_Types].xml` gives a part of the archive (`parts`: lower-case names) a macro content type. */
export function declaresMacros(xml: string, parts: readonly string[]): boolean {
  if (elements(xml, 'Override').some((o) => MACRO_TYPE.test(attribute(o, 'ContentType')))) return true;
  const extensions = new Set(parts.map((p) => /\.([^./]+)$/.exec(p)?.[1] ?? ''));
  return elements(xml, 'Default').some(
    (d) => VBA_TYPE.test(attribute(d, 'ContentType')) && extensions.has(attribute(d, 'Extension').toLowerCase()),
  );
}

function textOf(content: unknown): string | null {
  if (content instanceof Uint8Array) return new TextDecoder().decode(content);
  return typeof content === 'string' ? content : null;
}

/**
 * Throws NOT_XLSX when the parts of an opened workbook (SheetJS `bookFiles`: part name -> entry with `content`) hold a
 * VBA project or give a part a macro content type. Anything that is not such a map is left alone.
 */
export function assertNoMacroParts(files: unknown): void {
  if (typeof files !== 'object' || files === null) return;
  const entries = Object.entries(files);
  const parts = entries.map(([key]) => partName(key)).filter((p) => p !== '' && !p.endsWith('/'));
  if (parts.some(isVbaPart)) throw macroWorkbook();
  const types = entries.find(([key]) => partName(key) === CONTENT_TYPES)?.[1];
  const text = typeof types === 'object' && types !== null ? textOf((types as { readonly content?: unknown }).content) : null;
  if (text !== null && declaresMacros(text, parts)) throw macroWorkbook();
}
