'use client';

import { useMemo } from 'react';
import type { User } from '@innovo/contracts';
import { Button, DataTable, EmptyState, Tag, type Column } from '@innovo/ui';
import { byRole, groupLabel, initialsOf, projectChips, roleCounts } from '../lib/role-groups';
import { usersMessages as m } from '../messages';
import { RowMenu } from './row-menu';

export interface UserActions {
  onEdit: (user: User) => void;
  onReset: (user: User) => void;
  onToggleStatus: (user: User) => void;
  /** Id of the user whose status change is in flight. */
  busyId: string | null;
}

/**
 * Initials circle (slate on light, aqua on dark), name 14 / 600 with the e-mail muted beneath, then the status chips
 * when the account is not normal (D54: no Status column that is empty for almost every row).
 */
function PersonCell({ user }: { user: User }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-[13px] font-semibold leading-none text-on-primary">
        {initialsOf(user.name)}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-semibold">{user.name}</span>
        <span className="truncate text-caption text-fg-muted">{user.email}</span>
        {(user.status === 'DISABLED' || user.mustChangePassword) && (
          <span className="mt-1">
            <StatusCell user={user} />
          </span>
        )}
      </span>
    </span>
  );
}

/** Up to three project codes as chips, then "+n"; administrators see every project. */
function ProjectsCell({ user, names }: { user: User; names: ReadonlyMap<string, string> }) {
  const { chips, more, all } = projectChips(user, names);
  if (all) return <span className="text-sm text-fg-muted">{m.allProjects}</span>;
  if (chips.length === 0) return <span className="text-sm text-fg-muted">{m.noProjects}</span>;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {chips.map((code) => (
        <span key={code} className="rounded-full border border-row px-2 py-0.5 text-caption font-medium">
          {code}
        </span>
      ))}
      {more > 0 && <span className="text-caption text-fg-muted">{m.moreProjects(more)}</span>}
    </span>
  );
}

/** A status chip only when the account is not in its normal state (Disabled, Temporary password). */
function StatusCell({ user }: { user: User }) {
  return (
    <span className="flex flex-wrap gap-1">
      {user.status === 'DISABLED' && <Tag tone="terminated" icon="ban">{m.status.DISABLED}</Tag>}
      {user.mustChangePassword && <Tag tone="information" icon="clock">{m.status.mustChange}</Tag>}
    </span>
  );
}

function ActionsCell({ user, actions }: { user: User; actions: UserActions }) {
  const active = user.status === 'ACTIVE';
  return (
    <RowMenu
      label={m.actions.menu(user.name)}
      items={[
        { id: 'edit', label: m.actions.editShort, onSelect: () => actions.onEdit(user) },
        { id: 'reset', label: m.actions.resetShort, onSelect: () => actions.onReset(user) },
        {
          id: 'status',
          label: active ? m.actions.disableShort : m.actions.enableShort,
          danger: active,
          disabled: actions.busyId === user.id,
          onSelect: () => actions.onToggleStatus(user),
        },
      ]}
    />
  );
}

function columnsFor(names: ReadonlyMap<string, string>, actions: UserActions): Column<User>[] {
  return [
    { id: 'name', header: m.columns.name, cell: (u) => <PersonCell user={u} /> },
    { id: 'projects', header: m.columns.projects, width: '16rem', hideBelow: 'md', cell: (u) => <ProjectsCell user={u} names={names} /> },
    // Audit 2026-11-23: "Actions" needs 6.5rem; the status chips live in the name cell at every width (D54).
    { id: 'actions', header: m.columns.actions, width: '6.5rem', align: 'end', cell: (u) => <ActionsCell user={u} actions={actions} /> },
  ];
}

interface UsersTableProps {
  users: readonly User[];
  projectNames: ReadonlyMap<string, string>;
  actions: UserActions;
  loading: boolean;
  onCreate: () => void;
}

/**
 * Users grouped by role (docs/design/v2-direction.md 14.3): each group headed by the role, what it can do and its size;
 * a row opens Edit, the "…" menu holds Edit, Reset password and Disable / Enable.
 */
export function UsersTable({ users, projectNames, actions, loading, onCreate }: UsersTableProps) {
  const ordered = useMemo(() => byRole(users), [users]);
  const counts = useMemo(() => roleCounts(users), [users]);
  return (
    <DataTable
      caption={m.tableCaption}
      columns={columnsFor(projectNames, actions)}
      rows={ordered}
      getRowId={(u) => u.id}
      loading={loading}
      onRowClick={actions.onEdit}
      rowChevron={false}
      groupBy={(u) => ({ id: u.role, label: groupLabel(u.role, counts.get(u.role) ?? 0) })}
      layout="fixed"
      minTableWidth="19rem"
      scroll="page"
      empty={
        <EmptyState
          title={m.empty.title}
          description={m.empty.message}
          action={
            <Button icon="plus" onClick={onCreate}>
              {m.createButton}
            </Button>
          }
        />
      }
    />
  );
}
