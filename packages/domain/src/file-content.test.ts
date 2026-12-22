import { describe, expect, it } from 'vitest';
import { checkFileContent, isUtf8, zipPartNames } from './file-content';
import { zipOf } from './__tests__/zip.fixture';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const bytes = (...values: number[]) => new Uint8Array(values);
/** UTF-8 bytes of a string without platform APIs (the package has no DOM / Node types). */
const text = (value: string): Uint8Array =>
  Uint8Array.from(encodeURIComponent(value).match(/%[0-9A-F]{2}|[^%]/g) ?? [], (part) =>
    part.length === 3 ? parseInt(part.slice(1), 16) : part.charCodeAt(0),
  );

describe('checkFileContent: the bytes must be the type of the extension', () => {
  it('accepts real PDF, PNG and JPEG bytes', () => {
    expect(checkFileContent('application/pdf', text('%PDF-1.7\n...'))).toBeNull();
    expect(checkFileContent('application/pdf', text('\r\n %PDF-1.4'))).toBeNull();
    expect(checkFileContent('image/png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBeNull();
    expect(checkFileContent('image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0, 0))).toBeNull();
  });

  it('refuses bytes of another type behind a known extension', () => {
    expect(checkFileContent('application/pdf', text('<html><script>'))).toBe('CONTENT_MISMATCH');
    expect(checkFileContent('application/pdf', new Uint8Array(2000).fill(0x20))).toBe('CONTENT_MISMATCH');
    expect(checkFileContent('image/png', bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('CONTENT_MISMATCH');
    expect(checkFileContent('image/jpeg', text('MZ\x90\x00'))).toBe('CONTENT_MISMATCH');
    expect(checkFileContent('image/jpeg', new Uint8Array(0))).toBe('CONTENT_MISMATCH');
    expect(checkFileContent('application/x-msdownload', text('MZ'))).toBe('CONTENT_MISMATCH');
  });

  it('accepts plain UTF-8 text (BOM included) and refuses NULs, UTF-16 and invalid UTF-8', () => {
    expect(checkFileContent('text/plain', text('Hello, Schön – ok'))).toBeNull();
    expect(checkFileContent('text/plain', bytes(0xef, 0xbb, 0xbf, 0x41))).toBeNull();
    expect(checkFileContent('text/plain', new Uint8Array(0))).toBeNull();
    expect(checkFileContent('text/plain', bytes(0x41, 0x00, 0x42))).toBe('TEXT_NOT_PLAIN');
    expect(checkFileContent('text/plain', bytes(0xff, 0xfe, 0x41, 0x00))).toBe('TEXT_NOT_PLAIN');
    expect(checkFileContent('text/plain', bytes(0x41, 0xc3, 0x28))).toBe('TEXT_NOT_PLAIN');
  });

  it('accepts a .docx / .xlsx with the parts of its type and refuses the other type or a plain zip', () => {
    const docx = zipOf(['[Content_Types].xml', '_rels/.rels', 'word/document.xml']);
    const xlsx = zipOf(['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
    expect(checkFileContent(DOCX, docx)).toBeNull();
    expect(checkFileContent(XLSX, xlsx)).toBeNull();
    expect(checkFileContent(DOCX, xlsx)).toBe('CONTENT_MISMATCH');
    expect(checkFileContent(XLSX, zipOf(['readme.txt']))).toBe('CONTENT_MISMATCH');
    expect(checkFileContent(XLSX, text('%PDF-1.4'))).toBe('CONTENT_MISMATCH');
    expect(checkFileContent(DOCX, docx.subarray(0, docx.length - 10))).toBe('CONTENT_MISMATCH');
  });

  it('refuses macro-enabled workbooks and documents (a VBA project), whatever the case of the name', () => {
    expect(checkFileContent(XLSX, zipOf(['[Content_Types].xml', 'xl/workbook.xml', 'xl/vbaProject.bin']))).toBe('MACRO_ENABLED');
    expect(checkFileContent(DOCX, zipOf(['[Content_Types].xml', 'word/document.xml', 'word/VBAPROJECT.BIN']))).toBe('MACRO_ENABLED');
  });

  it('finds a VBA project hidden from the central directory in a local header', () => {
    const clean = zipOf(['[Content_Types].xml', 'xl/workbook.xml']);
    const hidden = new Uint8Array([...zipOf(['xl/vbaProject.bin']).subarray(0, 47), ...clean]);
    expect(checkFileContent(XLSX, hidden)).toBe('MACRO_ENABLED');
  });
});

describe('isUtf8', () => {
  it('accepts every well-formed sequence and refuses overlong forms, surrogates, truncation and stray bytes', () => {
    const bytes = (...values: number[]) => new Uint8Array(values);
    expect(isUtf8(text('a \u00e9 \u20ac \u{1f600}'))).toBe(true);
    expect(isUtf8(bytes(0xc0, 0xaf))).toBe(false);
    expect(isUtf8(bytes(0xe0, 0x80, 0xaf))).toBe(false);
    expect(isUtf8(bytes(0xed, 0xa0, 0x80))).toBe(false);
    expect(isUtf8(bytes(0xf4, 0x90, 0x80, 0x80))).toBe(false);
    expect(isUtf8(bytes(0xe2, 0x82))).toBe(false);
    expect(isUtf8(bytes(0x80))).toBe(false);
  });
});

describe('zipPartNames', () => {
  it('lists the parts in lower case and returns null for bytes that are no zip', () => {
    expect(zipPartNames(zipOf(['A/B.xml', 'c.bin']))).toEqual(['a/b.xml', 'c.bin']);
    expect(zipPartNames(text('not a zip at all, long enough to scan'))).toBeNull();
    expect(zipPartNames(new Uint8Array(3))).toBeNull();
  });
});
