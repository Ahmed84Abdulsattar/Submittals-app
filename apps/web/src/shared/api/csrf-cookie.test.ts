// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { csrfTokenOf } from './http-transport';

describe('CSRF cookie (security review W3)', () => {
  it('reads the production __Host- cookie first, then the plain one of http development', () => {
    expect(csrfTokenOf('__Host-innovo_csrf=secure%2B1; innovo_csrf=plain')).toBe('secure+1');
    expect(csrfTokenOf('innovo_csrf=plain; theme=dark')).toBe('plain');
    expect(csrfTokenOf('innovo.theme=dark')).toBeUndefined();
    expect(csrfTokenOf('')).toBeUndefined();
  });

  it('does not take a look-alike name', () => {
    expect(csrfTokenOf('x-innovo_csrf=evil; __Host-innovo_csrf2=evil')).toBeUndefined();
  });
});
