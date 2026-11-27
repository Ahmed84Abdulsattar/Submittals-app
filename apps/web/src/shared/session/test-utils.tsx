import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import type { Me, ProblemCode, Role } from '@innovo/contracts';
import { ToastProvider } from '@innovo/ui';
import { ApiProvider, ApiError, type ApiClient } from '../api';
import { mockClient } from '../project/test-utils';

const ADMIN_PERMISSIONS: Me['permissions'] = ['users:manage', 'projects:read', 'kpis:read'];

export function meOf(role: Role, overrides: Partial<Me> = {}): Me {
  return {
    id: `u-${role}`,
    name: 'Amira Admin',
    email: 'admin@innovogroup.com',
    role,
    permissions: role === 'ADMIN' ? ADMIN_PERMISSIONS : ['projects:read'],
    projectIds: [],
    mustChangePassword: false,
    ...overrides,
  };
}

/** The 401 the API answers when nobody is signed in. */
export const unauthenticated = (): ApiError =>
  new ApiError(401, '/me', {
    type: 'about:blank',
    title: 'Not signed in',
    status: 401,
    code: 'UNAUTHENTICATED',
  });

export function problem(status: number, code: ProblemCode, detail?: string): ApiError {
  return new ApiError(status, '/x', { type: 'about:blank', title: code, status, code, detail });
}

/** Renders under the providers a session-aware screen needs; only the given ApiClient methods exist. */
export function renderWithSession(ui: ReactElement, methods: Partial<ApiClient>) {
  return render(
    <ApiProvider client={mockClient(methods)}>
      <ToastProvider>{ui}</ToastProvider>
    </ApiProvider>,
  );
}
