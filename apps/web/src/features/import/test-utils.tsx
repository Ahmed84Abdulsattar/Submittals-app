import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import type {
  AnalysisReady,
  FileSummary,
  ImportAttention,
  Me,
  Permission,
  SharePointStatus,
  SourceFileRef,
  SyncRun,
} from '@innovo/contracts';
import { ToastProvider } from '@innovo/ui';
import { ApiProvider, type ApiClient } from '@/shared/api';
import { CurrentProjectProvider } from '@/shared/project';
import { mockClient, projectMethods } from '@/shared/project/test-utils';
import { ImportPage } from './import-page';

export const ADMIN: readonly Permission[] = [
  'projects:read',
  'projects:approve',
  'projects:create',
  'users:manage',
  'sync:read',
  'sync:run',
  'sync:manage',
  'legacy:import',
  'legacy:switch',
  'mapping:read',
  'snapshot:close',
];
export const ENGINEER: readonly Permission[] = ['projects:read', 'sync:read', 'sync:run'];
export const VIEWER: readonly Permission[] = ['projects:read', 'sync:read'];

export const meWith = (permissions: readonly Permission[]): Me => ({
  id: 'u1',
  name: 'Demo',
  email: 'demo@innovogroup.com',
  role: 'ADMIN',
  permissions: [...permissions],
  projectIds: ['p1'],
  mustChangePassword: false,
});

export const counts: SyncRun['counts'] = {
  rows: 120,
  new: 3,
  changed: 2,
  unchanged: 115,
  removed: 0,
  warnings: 0,
  skipped: 0,
  correctionsResolved: 0,
  correctionsInConflict: 0,
  mepExcluded: 0,
  normalisedStatuses: 0,
  skippedByReason: {},
};

export const run = (overrides: Partial<SyncRun> = {}): SyncRun => ({
  id: 'r1',
  trigger: 'UPLOAD',
  fileId: 'f1',
  projectId: 'p1',
  logType: 'SD',
  source: 'UNIFIED',
  dryRun: false,
  startedAt: '2026-11-16T09:15:00.000Z',
  finishedAt: '2026-11-16T09:15:05.000Z',
  status: 'SUCCEEDED',
  counts,
  rejectReason: null,
  holds: [],
  fileWarnings: [],
  createdProject: false,
  ...overrides,
});

export const sourceFile: SourceFileRef = {
  id: 'f1',
  projectId: 'p1',
  logType: 'SD',
  source: 'UNIFIED',
  origin: 'SHAREPOINT',
  sharepointItemId: null,
  eTag: '"abc123"',
  path: '/sd.xlsx',
  fileName: 'i128 SD Log.xlsx',
  lastModified: '2026-11-15T08:00:00.000Z',
  templateVersion: 'unified-v1',
  profileId: 'unified-sd',
  status: 'ACTIVE',
  lastSyncRunId: 'r1',
};

const page = <T,>(items: T[]) => ({ items, page: 1, pageSize: 10, total: items.length, totalPages: 1 });

/** The calls the import screen makes on load; tests override what they care about. */
export function renderImport(permissions: readonly Permission[], overrides: Partial<ApiClient> = {}) {
  const client = mockClient({
    ...projectMethods(),
    getMe: () => Promise.resolve(meWith(permissions)),
    getSharePointStatus: () => Promise.resolve(sharePointOff),
    getAppConfig: () => Promise.resolve({ allowLogEdits: true, sharepointConfigured: false, allowedEmailDomain: 'innovogroup.com', correctableFields: { SD: [], MS: [], AB: [] } }),
    getImportAttention: () => Promise.resolve(attention()),
    listMonthsAwaitingClose: () => Promise.resolve({ items: [] }),
    listSourceFiles: () => Promise.resolve({ items: [sourceFile] }),
    listSyncRuns: () => Promise.resolve(page([run()])),
    getSyncRun: () => Promise.resolve(run()),
    listRowWarnings: () => Promise.resolve(page([])),
    listSkippedRows: () => Promise.resolve(page([])),
    ...overrides,
  });
  render(
    <ApiProvider client={client}>
      <CurrentProjectProvider>
        <ToastProvider>
          <ImportPage />
        </ToastProvider>
      </CurrentProjectProvider>
    </ApiProvider>,
  );
  return client;
}

export const xlsx = () =>
  new File(['x'], 'log.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

export const spy = <T,>(value: T) => vi.fn().mockResolvedValue(value);

/** Opens the "Upload Excel" panel (no field is shown before a file is chosen). */
export async function openUpload(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: 'Upload Excel' }));
  return screen.findByRole('dialog', { name: 'Upload Excel' });
}

/** Chooses a file the way the hidden input receives it. */
export const chooseFile = (file: File = xlsx()) =>
  fireEvent.change(screen.getByTestId('file-input'), { target: { files: [file] } });

/** An analysis the file reads cleanly with: an existing project, 379 submittals. */
export const ready = (overrides: Partial<AnalysisReady> = {}): AnalysisReady => ({
  outcome: 'READY',
  uploadId: 'up1',
  expiresAt: '2026-11-19T09:00:00.000Z',
  fileName: 'log.xlsx',
  format: 'UNIFIED',
  logType: 'SD',
  project: { code: 'i128', name: 'Tower', exists: true, projectId: 'p1' },
  counts: { rows: 379, new: 379, changed: 0, removed: 0, unchanged: 0, skipped: 0, toReview: 0, warnings: 0, mepExcluded: 0 },
  fileWarnings: [],
  sheets: [{ name: 'SD Log', rows: 381, used: true }],
  skippedRows: [],
  reviewRows: [],
  canCommit: true,
  ...overrides,
});

export const sharePointOff: SharePointStatus = {
  enabled: false,
  auth: null,
  signIn: { state: 'NOT_REQUIRED', challenge: null },
  account: null,
  lastPollAt: null,
  health: null,
  folders: [],
};

export const fileSummary = (overrides: Partial<FileSummary> = {}): FileSummary => ({
  id: 'f1',
  fileName: 'i128 SD Log.xlsx',
  project: { id: 'p1', code: 'i128', name: 'Project i128' },
  logType: 'SD',
  format: 'UNIFIED',
  origin: 'UPLOAD',
  uploadedBy: { id: 'u1', name: 'Demo' },
  uploadedAt: '2026-11-16T09:15:00.000Z',
  lastModifiedAt: '2026-11-15T08:00:00.000Z',
  status: 'IN_USE',
  counts: { added: 3, changed: 2, removed: 0 },
  rowsToReview: 0,
  refusedReason: null,
  ...overrides,
});

export const attention = (overrides: Partial<ImportAttention> = {}): ImportAttention => ({
  waitingSyncs: 0,
  waitingFiles: [],
  rowsToReview: 0,
  recentFiles: [],
  failedSyncs: 0,
  failedFiles: [],
  missingLogs: 0,
  missingFiles: [],
  ...overrides,
});
