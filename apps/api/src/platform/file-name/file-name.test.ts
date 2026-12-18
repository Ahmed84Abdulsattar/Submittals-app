import { describe, expect, it } from 'vitest';
import { contentDisposition, safeFileName } from './file-name';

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

describe('contentDisposition', () => {
  it('is an attachment with the safe name in both forms', () => {
    expect(contentDisposition('a b.pdf')).toBe(
      `attachment; filename="a_b.pdf"; filename*=UTF-8''a_b.pdf`,
    );
  });
});
