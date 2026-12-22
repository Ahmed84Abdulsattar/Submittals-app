import type { FileSummary } from '@innovo/contracts';

/** One uploaded log as the Files list shows it (in use, three added, two changed, one removed); `overrides` change it. */
export const fileSummary = (overrides: Partial<FileSummary> = {}): FileSummary => ({
  id: 'f1',
  fileName: 'i128 SD Log.xlsx',
  project: { id: 'p1', code: 'i128', name: 'Project i128' },
  logType: 'SD',
  format: 'UNIFIED',
  origin: 'UPLOAD',
  uploadedBy: { id: 'u1', name: 'Amira Admin' },
  uploadedAt: '2026-11-16T09:15:00.000Z',
  lastModifiedAt: '2026-11-15T08:00:00.000Z',
  status: 'IN_USE',
  counts: { added: 3, changed: 2, removed: 1 },
  rowsToReview: 0,
  refusedReason: null,
  ...overrides,
});
