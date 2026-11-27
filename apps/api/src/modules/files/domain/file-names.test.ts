import { describe, expect, it } from 'vitest';
import {
  contentDisposition,
  contentTypeOf,
  isAllowedClientType,
  safeFileName,
} from './file-names';

describe('safeFileName', () => {
  it('cuts the name down to a safe alphabet and drops path parts', () => {
    expect(safeFileName('../../etc/pass wd<script>.pdf')).toBe('pass_wd_script_.pdf');
    expect(safeFileName('C:\\temp\\plan.pdf')).toBe('plan.pdf');
  });

  it('removes leading dots, limits the length and never returns an empty name', () => {
    expect(safeFileName('.hidden')).toBe('hidden');
    expect(safeFileName('...')).toBe('file');
    expect(safeFileName('x'.repeat(300) + '.pdf')).toHaveLength(100);
    expect(safeFileName('')).toBe('file');
  });
});

describe('contentTypeOf', () => {
  it('maps the allow-listed extensions, case-insensitively', () => {
    expect(contentTypeOf('Plan.PDF')).toBe('application/pdf');
    expect(contentTypeOf('photo.jpeg')).toBe('image/jpeg');
  });

  it('refuses everything else, including a name without extension', () => {
    expect(contentTypeOf('run.exe')).toBeUndefined();
    expect(contentTypeOf('page.html')).toBeUndefined();
    expect(contentTypeOf('pdf')).toBeUndefined();
  });
});

describe('isAllowedClientType', () => {
  it('accepts an empty or allow-listed declaration only', () => {
    expect(isAllowedClientType('')).toBe(true);
    expect(isAllowedClientType('application/pdf')).toBe(true);
    expect(isAllowedClientType('application/x-msdownload')).toBe(false);
  });
});

describe('contentDisposition', () => {
  it('is an attachment with the safe name in both forms', () => {
    expect(contentDisposition('a b.pdf')).toBe(
      `attachment; filename="a_b.pdf"; filename*=UTF-8''a_b.pdf`,
    );
  });
});
