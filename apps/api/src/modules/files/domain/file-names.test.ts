import { describe, expect, it } from 'vitest';
import { contentTypeOf, isAllowedClientType } from './file-names';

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
