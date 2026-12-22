'use client';

import { useMemo } from 'react';
import type { ProjectSummary } from '@innovo/contracts';
import { Button, ErrorState, PageHeader } from '@innovo/ui';
import { useProjectOptions } from '@/shared/filters';
import { NoAccessState } from '@/shared/feedback';
import { ReportBoundary } from '@/shared/project';
import { useCan, useMe } from '@/shared/session';
import { useUsers } from '@/shared/users';
import { useUserActions } from '../hooks/use-user-actions';
import { useAppConfig } from '@/shared/session';
import { usersMessages as m } from '../messages';
import { DisableUserDialog } from './disable-user-dialog';
import { ResetPasswordDialog } from './reset-password-dialog';
import { TemporaryPasswordDialog } from './temporary-password-dialog';
import { UserFormDialog } from './user-form-dialog';
import { UsersTable } from './users-table';
import { busyMessageOf } from '@/shared/api';

/** Admin screen: every account, with create, edit, reset password and disable / enable. */
export function UsersPage() {
  const { isLoading: meLoading } = useMe();
  const allowed = useCan('users:manage');
  const config = useAppConfig();
  if (meLoading || !allowed) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={m.pageTitle} />
        <ReportBoundary isLoading={meLoading} error={null} onRetry={() => undefined}>
          <NoAccessState title={m.noAccess.title} description={m.noAccess.message} />
        </ReportBoundary>
      </div>
    );
  }
  return <Accounts domain={config.data?.allowedEmailDomain} />;
}

/**
 * Only drawn for an administrator, so nobody else asks for the accounts or the projects to choose from. `domain` is
 * undefined until the settings have loaded.
 */
function Accounts({ domain }: { domain: string | undefined }) {
  const { projects } = useProjectOptions(false);
  const actions = useUserActions();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={m.pageTitle}
        actions={
          <Button icon="plus" onClick={actions.openCreate} disabled={domain === undefined}>
            {m.createButton}
          </Button>
        }
      />
      <UsersList actions={actions} projects={projects} />
      <Dialogs actions={actions} domain={domain ?? ''} projects={projects} />
    </div>
  );
}

function UsersList({ actions, projects }: { actions: ReturnType<typeof useUserActions>; projects: readonly ProjectSummary[] }) {
  const users = useUsers();
  const { me } = useMe();
  const projectNames = useMemo(() => new Map(projects.map((p) => [p.id, p.code])), [projects]);
  if (users.isError) {
    return <ErrorState title={m.loadFailed.title} message={busyMessageOf(users.error) ?? m.loadFailed.message} onRetry={() => void users.refetch()} />;
  }
  return (
    <UsersTable
      users={users.data?.items ?? []}
      projectNames={projectNames}
      loading={users.isPending}
      actions={{ onEdit: actions.openEdit, onReset: actions.openReset, onToggleStatus: actions.toggleStatus, busyId: actions.busyId, ownId: me?.id }}
      onCreate={actions.openCreate}
    />
  );
}

type DialogsProps = {
  actions: ReturnType<typeof useUserActions>;
  domain: string;
  projects: Parameters<typeof UserFormDialog>[0]['projects'];
};

function Dialogs({ actions, domain, projects }: DialogsProps) {
  const { dialog, close } = actions;
  const { me } = useMe();
  if (dialog === null) return null;
  switch (dialog.kind) {
    case 'create':
      return (
        <UserFormDialog domain={domain} projects={projects} onClose={close} onCreated={actions.showCreated} onUpdated={actions.updated} />
      );
    case 'edit':
      return (
        <UserFormDialog
          key={dialog.user.id}
          user={dialog.user}
          own={dialog.user.id === me?.id}
          domain={domain}
          projects={projects}
          onClose={close}
          onCreated={actions.showCreated}
          onUpdated={actions.updated}
        />
      );
    case 'reset':
      return <ResetPasswordDialog user={dialog.user} onClose={close} onReset={actions.showReset} />;
    case 'disable':
      return <DisableUserDialog user={dialog.user} onClose={close} onDisabled={actions.disabled} />;
    case 'secret':
      return <TemporaryPasswordDialog secret={dialog.secret} onClose={close} />;
  }
}
