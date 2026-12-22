import { describe, expect, it } from 'vitest';
import type { FileCatalog, FileFilter } from './file-catalog';
import { ListFiles } from './list-files.use-case';
import { SYSTEM_ACTOR } from './ports';
import type { ReviewRows } from './review-ports';

function listFiles(timeZone: string) {
  const filters: FileFilter[] = [];
  const catalog = {
    list: (filter: FileFilter) => {
      filters.push(filter);
      return Promise.resolve([]);
    },
  } as unknown as FileCatalog;
  const reviews = { countsByFile: () => Promise.resolve(new Map()) } as unknown as ReviewRows;
  const visibility = { canSee: () => Promise.resolve(true) };
  return { filters, list: new ListFiles(catalog, reviews, visibility, { businessTimeZone: timeZone }) };
}

describe('ListFiles: the upload date filter', () => {
  it('covers whole business days in the business time zone, both ends included', async () => {
    const { filters, list } = listFiles('Asia/Dubai');
    await list.execute(SYSTEM_ACTOR, { projectId: 'p1', from: '2026-10-01', to: '2026-10-31' });
    expect(filters).toEqual([
      { projectId: 'p1', from: new Date('2026-09-30T20:00:00.000Z'), to: new Date('2026-10-31T19:59:59.999Z') },
    ]);
  });

  it('leaves an open end open', async () => {
    const { filters, list } = listFiles('UTC');
    await list.execute(SYSTEM_ACTOR, { from: '2026-10-01' });
    expect(filters).toEqual([{ from: new Date('2026-10-01T00:00:00.000Z') }]);
  });
});
