import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import type { FilterOptions, Me, Permission } from '@innovo/contracts';
import { ToastProvider } from '@innovo/ui';
import { ApiProvider, type ApiClient } from '../api';
import { mockClient, projectMethods } from '../project/test-utils';

export const filterOptions: FilterOptions = {
  subcontractors: ['Acme Facades'],
  location1: [],
  location2: ['Block A'],
  location3: [],
  categories: ['Doors'],
  groups: ['Architectural'],
  disciplines: ['ARC'],
};

export function meWith(permissions: readonly Permission[]): Me {
  return {
    id: 'u1',
    name: 'Test user',
    email: 'user@innovogroup.com',
    role: 'ADMIN',
    permissions: [...permissions],
    projectIds: [],
    mustChangePassword: false,
  };
}

export const ADMIN_PERMISSIONS: readonly Permission[] = ['kpis:read', 'snapshot:read', 'snapshot:close', 'snapshot:reclose'];

/** Renders a report screen with the project list, filter options and session calls every one of them makes. */
export function renderScreen(ui: ReactElement, overrides: Partial<ApiClient>, permissions: readonly Permission[] = ADMIN_PERMISSIONS) {
  const client = mockClient({
    ...projectMethods(),
    getFilterOptions: () => Promise.resolve(filterOptions),
    getPortfolioFilterOptions: () => Promise.resolve(filterOptions),
    getMe: () => Promise.resolve(meWith(permissions)),
    ...overrides,
  });
  return render(
    <ApiProvider client={client}>
      <ToastProvider>{ui}</ToastProvider>
    </ApiProvider>,
  );
}
