import type { ProjectAdminRow, User } from '@innovo/contracts';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import type { ApiClient } from '@/shared/api';
import { project, projectMethods } from '@/shared/project/test-utils';
import { meOf, renderWithSession } from '@/shared/session/test-utils';
import { ProjectSettingsPage } from '../project-settings-page';

export const spy = <T,>(value: T) => vi.fn().mockResolvedValue(value);
export const ADMIN = ['users:manage', 'projects:read', 'projects:approve', 'sync:manage'] as const;

export const row = (o: Partial<ProjectAdminRow> = {}): ProjectAdminRow => ({
  id: 'p1',
  code: 'i128',
  name: 'Project i128',
  status: 'ACTIVE',
  files: {
    SD: { id: 'f1', fileName: 'i128 SD Log.xlsx', status: 'IN_USE', uploadedAt: '2026-11-16T09:15:00.000Z' },
    MS: null,
    AB: { id: 'f2', fileName: 'i128 AB Log.xlsx', status: 'IN_USE', uploadedAt: '2026-11-17T09:15:00.000Z' },
  },
  submittals: { SD: 379, MS: 0, AB: 42 },
  rowsToReview: 5,
  lastImportAt: '2026-11-16T09:15:00.000Z',
  memberCount: 3,
  image: null,
  ...o,
});

export const user = (id: string, name: string, role: User['role'] = 'ENGINEER'): User => ({
  id,
  name,
  email: `${id}@innovogroup.com`,
  role,
  status: 'ACTIVE',
  mustChangePassword: false,
  projectIds: [],
});

export function render(ui: ReactElement, methods: Partial<ApiClient> = {}, role: 'ADMIN' | 'ENGINEER' = 'ADMIN') {
  const client = {
    ...projectMethods(),
    getMe: () => Promise.resolve(meOf(role, role === 'ADMIN' ? { permissions: [...ADMIN] } : {})),
    listAdminProjects: () => Promise.resolve({ items: [row()] }),
    ...methods,
  };
  renderWithSession(ui, client);
  return client;
}

export function renderSettings(methods: Partial<ApiClient> = {}, code = 'i128') {
  return render(
    <ProjectSettingsPage
      projectCode={code}
      files={(id) => <p>files of {id}</p>}
      review={(id) => <p>review of {id}</p>}
      upload={(label) => <button type="button">{label}</button>}
    />,
    { getProject: () => Promise.resolve(project), listUsers: () => Promise.resolve({ items: [user('u2', 'Sara'), user('u3', 'Omar'), user('u1', 'Amira', 'ADMIN')] }), ...methods },
  );
}
