import type {
  AppConfig,
  FilterOptions,
  Me,
  MsSubmittal,
  Permission,
  SdSubmittal,
  SubmittalPage,
} from '@innovo/contracts';
import { ToastProvider } from '@innovo/ui';
import { render } from '@testing-library/react';
import { ApiProvider, type ApiClient } from '@/shared/api';
import { project, mockClient, projectMethods } from '@/shared/project/test-utils';
import { meWith as sharedMeWith } from '@/shared/test/me';
import { ConflictsPage } from '../components/conflicts-page';
import { RegisterPage } from '../components/register-page';
import { withScopeBar } from '@/shared/layout/test-scope';
import { resetUrl } from './navigation-mock';

export { project };

/** Fields every row has, as the API would send them (calculated fields included, never computed here). */
const core = {
  projectId: 'p1',
  rev: 0,
  folderLink: null,
  discipline: 'ARC',
  subcontractor: null,
  subconTransmittalNo: null,
  workflowRef: null,
  plannedSubmissionDate: null,
  dateSubmitted: '2026-09-01',
  dateReturned: null,
  consultantCode: null,
  remarks: null,
  revisionState: 'L',
  status: 'UR',
  statusDescription: 'Under Review',
  submissionDelayDays: null,
  daysUnderReview: 14,
  reviewPeriodDays: 14,
  dueDate: '2026-09-15',
  overdueDays: 5,
  overdueSource: 'EXCEL',
  customFields: {},
  source: 'UNIFIED',
  sourceRef: { fileId: 'f1', fileName: 'sd.xlsx', sheet: 'Shop Drawing', rowNumber: 10 },
  warnings: [],
  removedFromSource: false,
  retired: false,
  retiredAt: null,
  corrections: [],
  correctedInApp: false,
  createdAt: '2026-09-01T08:00:00.000Z',
  updatedAt: '2026-09-02T08:00:00.000Z',
} as const;

const baseRow: SdSubmittal = {
  ...core,
  id: 's1',
  logType: 'SD',
  submittalRef: 'SD-ARC-001',
  category: null,
  location1: null,
  location2: null,
  location3: null,
  title: 'Door schedule',
  drawingNo: null,
  drawingTitle: null,
  sheetCount: null,
  clearCopy: null,
  bbs: null,
  clearCopyFlag: false,
  drawings: [],
  customFields: {},
  warnings: [],
  corrections: [],
};

const baseMs: MsSubmittal = {
  ...core,
  id: 'm1',
  logType: 'MS',
  submittalRef: 'MS-001',
  category: 'Doors',
  group: 'Architectural',
  materialItem: 'Fire door',
  materialDescription: '60 minute fire door',
  manufacturer: 'Acme',
  dateReceivedFromSubcon: null,
  consultantResponseRef: null,
  nextAction: null,
  sampleRequired: null,
  sampleRef: null,
  sustainabilityReview: null,
  transmittalToSubcon: null,
  dateSentToSubcon: null,
  drawings: [],
  customFields: {},
  warnings: [],
  corrections: [],
};

export function row(overrides: Partial<SdSubmittal> = {}): SdSubmittal {
  return { ...baseRow, ...overrides };
}

export function msRow(overrides: Partial<MsSubmittal> = {}): MsSubmittal {
  return { ...baseMs, ...overrides };
}

export const approvedRow = row({
  id: 's2',
  submittalRef: 'SD-STR-002',
  discipline: 'STR',
  title: 'Slab reinforcement',
  consultantCode: 'B',
  status: 'B',
  statusDescription: 'Approved as Noted',
  dateReturned: '2026-09-10',
  daysUnderReview: 9,
  overdueDays: 0,
});

export const filterOptions: FilterOptions = {
  subcontractors: ['Acme Facades'],
  location1: ['Tower A'],
  location2: [],
  location3: [],
  categories: ['Doors'],
  groups: ['Architectural'],
  disciplines: ['ARC', 'STR'],
};

export function pageOf(items: (SdSubmittal | MsSubmittal)[], page = 1, total = items.length): SubmittalPage {
  return { items, page, pageSize: 50, total, totalPages: Math.max(1, Math.ceil(total / 50)) };
}

export const VIEWER: Permission[] = ['submittals:read', 'comments:read', 'attachments:read'];
export const TECHNICAL_MANAGER: Permission[] = [...VIEWER, 'submittal:correct', 'comments:write'];

export function meWith(permissions: Permission[]): Me {
  return sharedMeWith(permissions, { name: 'Test User', email: 'test@innovogroup.com', role: 'VIEWER' });
}

export function configWith(allowLogEdits: boolean): AppConfig {
  return {
    allowLogEdits,
    sharepointConfigured: false,
    allowedEmailDomain: 'innovogroup.com',
    correctableFields: { SD: ['title', 'dateReturned', 'consultantCode', 'sheetCount', 'overdueDays'], MS: ['manufacturer'], AB: [] },
    today: '2026-12-21',
    businessTimeZone: 'Asia/Dubai',
  };
}

/** Session and collaboration calls the drawer makes; the caller is a viewer with the corrections switch on. */
export function sessionMethods(permissions: Permission[] = VIEWER, allowLogEdits = true): Partial<ApiClient> {
  return {
    getMe: () => Promise.resolve(meWith(permissions)),
    getAppConfig: () => Promise.resolve(configWith(allowLogEdits)),
    listRowCorrections: () => Promise.resolve({ items: [], page: 1, pageSize: 200, total: 0, totalPages: 1 }),
    listComments: () => Promise.resolve({ items: [], page: 1, pageSize: 50, total: 0, totalPages: 1 }),
    listAttachments: () => Promise.resolve({ items: [] }),
    listCorrections: () => Promise.resolve({ items: [], page: 1, pageSize: 100, total: 0, totalPages: 1 }),
    listPortfolioCorrections: () => Promise.resolve({ items: [], page: 1, pageSize: 100, total: 0, totalPages: 1 }),
  };
}

/**
 * The register page on a fake API, scoped to project p1 (`?project=p1` is added unless the search names a project).
 * `overrides` replace single endpoints; unlisted calls fail the test loudly.
 */
export function renderRegister(overrides: Partial<ApiClient> = {}, initialSearch = ''): ApiClient {
  const search = new URLSearchParams(initialSearch);
  const scoped = search.has('project') ? initialSearch : ['project=p1', initialSearch].filter(Boolean).join('&');
  return mountRegister(overrides, scoped);
}

/** The register page on All projects (no `?project=`, D49): rows come from the portfolio submittals endpoint. */
export function renderRegisterAll(overrides: Partial<ApiClient> = {}, initialSearch = ''): ApiClient {
  return mountRegister({ listPortfolioSubmittals: () => Promise.resolve(pageOf([row(), approvedRow])), ...overrides }, initialSearch);
}

function mountRegister(overrides: Partial<ApiClient>, initialSearch: string): ApiClient {
  resetUrl(initialSearch);
  const client = mockClient({
    ...projectMethods(),
    ...sessionMethods(),
    getFilterOptions: () => Promise.resolve(filterOptions),
    getPortfolioFilterOptions: () => Promise.resolve(filterOptions),
    listSubmittals: () => Promise.resolve(pageOf([row(), approvedRow])),
    getSubmittal: (_p, id) => Promise.resolve(id === 's2' ? approvedRow : row()),
    listRevisions: () => Promise.resolve({ items: [row()] }),
    getSubmittalHistory: () => Promise.resolve({ stages: [], changes: [] }),
    ...overrides,
  });
  render(
    <ApiProvider client={client}>
      <ToastProvider>
        {/* Project and log are chosen in the shell's scope bar (ADR-0026), as a user does. */}
        {withScopeBar(<RegisterPage />)}
      </ToastProvider>
    </ApiProvider>,
  );
  return client;
}

/** The Corrections page on a fake API, on project p1 unless the search says otherwise. */
export function renderConflicts(overrides: Partial<ApiClient> = {}, search = 'project=p1'): ApiClient {
  resetUrl(search);
  const client = mockClient({ ...projectMethods(), ...sessionMethods(TECHNICAL_MANAGER), ...overrides });
  render(
    <ApiProvider client={client}>
      <ToastProvider>
        <ConflictsPage />
      </ToastProvider>
    </ApiProvider>,
  );
  return client;
}
