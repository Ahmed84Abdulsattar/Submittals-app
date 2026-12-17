import { vi } from 'vitest';
import type {
  FileActionPreview,
  FileDetail,
  FileSummary,
  ReviewRow,
  ReviewRowPage,
} from '@innovo/contracts';
import type { ReactElement } from 'react';
import type { ApiClient } from '@/shared/api';
import { projectMethods } from '@/shared/project/test-utils';
import { meOf, renderWithSession } from '@/shared/session/test-utils';

export const ADMIN = ['users:manage', 'projects:read', 'projects:approve', 'sync:read', 'sync:run', 'sync:manage'] as const;

export const spy = <T,>(value: T) => vi.fn().mockResolvedValue(value);

export const page = <T,>(items: T[]) => ({ items, page: 1, pageSize: 10, total: items.length, totalPages: 1 });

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

export const fileDetail = (overrides: Partial<FileDetail> = {}): FileDetail => ({
  ...fileSummary(),
  latestRunId: 'r1',
  holds: [],
  fileWarnings: [],
  skippedRows: 4,
  history: [
    {
      runId: 'r1',
      at: '2026-11-16T09:15:00.000Z',
      by: { id: 'u1', name: 'Amira Admin' },
      trigger: 'UPLOAD',
      outcome: 'IMPORTED',
      counts: { added: 3, changed: 2, removed: 1 },
    },
  ],
  dashboardCheck: null,
  allowed: { undo: true, reuse: false, delete: true },
  ...overrides,
});

export const preview = (overrides: Partial<FileActionPreview> = {}): FileActionPreview => ({
  action: 'UNDO',
  allowed: true,
  reason: null,
  consequence: 'The previous file i128 SD Log v1.xlsx will be used again.',
  willUse: { id: 'f0', fileName: 'i128 SD Log v1.xlsx' },
  logBecomesEmpty: false,
  submittalsAffected: 12,
  commentsAffected: 0,
  correctionsAffected: 0,
  attachmentsAffected: 0,
  permanent: false,
  ...overrides,
});

export const reviewRow = (overrides: Partial<ReviewRow> = {}): ReviewRow => ({
  id: 'rr1',
  fileId: 'f1',
  project: { id: 'p1', code: 'i128', name: 'Project i128' },
  logType: 'SD',
  sheet: 'Shop Drawings',
  rowNumber: 14,
  ref: 'SD-ARC-001',
  rev: null,
  missing: ['Rev', 'Category'],
  decision: 'PENDING',
  decidedBy: null,
  decidedAt: null,
  ...overrides,
});

export const reviewPage = (items: ReviewRow[], pending = items.length): ReviewRowPage => ({
  ...page(items),
  counts: { pending, accepted: 1, rejected: 2 },
});

/** Renders a screen as an administrator (or another role) with the calls every files screen makes. */
export function renderFiles(ui: ReactElement, methods: Partial<ApiClient> = {}, role: 'ADMIN' | 'ENGINEER' = 'ADMIN') {
  const client = {
    ...projectMethods(),
    getMe: () => Promise.resolve(meOf(role, role === 'ADMIN' ? { permissions: [...ADMIN] } : {})),
    listUsers: () => Promise.resolve({ items: [] }),
    listFiles: () => Promise.resolve(page([fileSummary()])),
    listFileReviewRows: () => Promise.resolve(reviewPage([])),
    listReviewRows: () => Promise.resolve(reviewPage([])),
    ...methods,
  };
  renderWithSession(ui, client);
  return client;
}
