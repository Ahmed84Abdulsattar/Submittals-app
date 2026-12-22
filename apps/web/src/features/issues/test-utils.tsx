import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import type { Issue } from '@innovo/contracts';
import { ToastProvider } from '@innovo/ui';
import { ApiProvider, type ApiClient } from '@/shared/api';
import { meOf } from '@/shared/session/test-utils';

/** A client with only the methods a test needs (no projects unless the test names some); calling any other method is a test bug and throws. */
export function fakeClient(methods: Partial<ApiClient>): ApiClient {
  const base: Partial<ApiClient> = {
    getMe: () => Promise.resolve(meOf('ADMIN', { permissions: ['issues:read', 'issues:write', 'issues:manage'] })),
    listProjects: () => Promise.resolve({ items: [] }),
    listIssueCategories: (type) => Promise.resolve({ type, items: [] }),
    ...methods,
  };
  return new Proxy(base, {
    get(target, name: string) {
      const method = target[name as keyof ApiClient];
      if (method === undefined) throw new Error(`Unexpected ApiClient call: ${name}`);
      return method;
    },
  }) as ApiClient;
}

export function renderWithApi(ui: ReactElement, client: ApiClient) {
  return render(
    <ApiProvider client={client}>
      <ToastProvider>{ui}</ToastProvider>
    </ApiProvider>,
  );
}

export const concern: Issue = {
  id: 'i1',
  type: 'CONCERN',
  title: 'Crane clash',
  buildingCodes: ['B1'],
  status: 'OPEN',
  issuedAt: null,
  actionBy: 'Contractor',
  targetDate: '2026-10-01',
  suggestion: 'Move the crane',
  letterReference: null,
  eiNo: null,
  risk: null,
  affectedActivities: null,
  originator: null,
  projectIds: [],
  submittals: [],
  category: null,
  resolution: null,
  actionsTaken: null,
  createdAt: '2026-11-01T08:00:00.000Z',
  closedAt: null,
};

export const impact: Issue = {
  ...concern,
  id: 'i2',
  type: 'IMPACT',
  title: 'Late drawings',
  actionBy: null,
  targetDate: null,
  suggestion: null,
  issuedAt: '2026-08-01',
  letterReference: 'L-12',
  eiNo: 'EI-3',
  risk: 'High',
  affectedActivities: 'Steel',
  originator: 'Consultant',
};

export function page(items: Issue[]) {
  return { items, page: 1, pageSize: 25, total: items.length, totalPages: 1 };
}
