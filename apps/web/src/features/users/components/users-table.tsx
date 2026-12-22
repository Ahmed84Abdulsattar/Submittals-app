'use client';

import { useMemo, useState } from 'react';
import type { User } from '@innovo/contracts';
import { Button, DataTable, EmptyState, Menu, Spinner, Tag, Tooltip, type Column, type MenuItem } from '@innovo/ui';
import { SearchField } from '@/shared/filters';
import { matchesText } from '@/shared/search';
import { initialsOf } from '@/shared/users';
import { byRole, groupLabel, projectChips, roleCounts } from '../lib/role-groups';
import { usersMessages as m } from '../messages';

export interface UserActions {
  onEdit: (user: User) => void;
  onReset: (user: User) => void;
  onToggleStatus: (user: User) => void;
  /** Id of the user whose status change is in flight. */
  busyId: string | null;
  /** The signed-in administrator: Disable is not offered on their own row. */
  ownId: string | undefined;
}

/**
 * Initials circle (slate on light, aqua on dark), name 14 / 600 with the e-mail muted beneath, then the status chips
 * when the account is not normal (D54: no Status column that is empty for almost every row).
 */
function PersonCell({ user }: { user: User }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold leading-none text-on-primary">
        {initialsOf(user.name)}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-semibold">{user.name}</span>
        <span className="truncate text-xs text-fg-muted">{user.email}</span>
        {(user.status === 'DISABLED' || user.mustChangePassword) && (
          <span className="mt-1">
            <StatusCell user={user} />
          </span>
        )}
      </span>
    </span>
  );
}

/** Up to three project codes as chips, then "+n" whose tooltip lists the rest; administrators see every project. */
function ProjectsCell({ user, names }: { user: User; names: ReadonlyMap<string, string> }) {
  const { chips, more, all } = projectChips(user, names);
  if (all) return <span className="text-sm text-fg-muted">{m.allProjects}</span>;
  if (chips.length === 0) return <span className="text-sm text-fg-muted">{m.noProjects}</span>;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {chips.map((code) => (
        <span key={code} className="rounded-sm border border-row px-2 py-0.5 text-xs font-medium">
          {code}
        </span>
      ))}
      {more.length > 0 && (
        <Tooltip content={more.join(', ')}>
          <button
            type="button"
            aria-label={m.moreProjectsLabel(more)}
            className="ui-focus ui-press inline-flex min-h-6 cursor-pointer items-center rounded-sm px-2 text-xs text-fg-muted hover:bg-hover hover:text-fg"
          >
            {m.moreProjects(more.length)}
          </button>
        </Tooltip>
      )}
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

/** The "…" of a row's menu button. */
const Dots = () => [0, 1, 2].map((i) => <span key={i} aria-hidden="true" className="size-1 rounded-full bg-current" />);

function ActionsCell({ user, actions }: { user: User; actions: UserActions }) {
  const active = user.status === 'ACTIVE';
  const own = user.id === actions.ownId;
  // Enable runs from the menu, which closes: the row's button turns into a spinner until the answer is in.
  const busy = actions.busyId === user.id;
  const items: MenuItem[] = [
    { id: 'edit', label: m.actions.editShort, onSelect: () => actions.onEdit(user) },
  ];
  // Not on your own row: a reset ends your session before the new password can be copied (use Change password).
  if (!own)
    items.push(
      { id: 'reset', label: m.actions.resetShort, onSelect: () => actions.onReset(user) },
      {
        id: 'status',
        label: active ? m.actions.disableShort : m.actions.enableShort,
        separated: active,
        loading: busy,
        // One status change at a time: another row waits until the answer is in (nothing is dropped).
        disabled: actions.busyId !== null && !busy,
        onSelect: () => actions.onToggleStatus(user),
      },
    );
  return (
    <Menu
      label={m.actions.menu(user.name)}
      title={m.actions.menu(user.name)}
      items={items}
      note={own ? m.disable.ownAccount : undefined}
      trigger={busy ? <Spinner size={16} label={m.statusChange.saving(user.name)} /> : <Dots />}
      triggerClassName="ui-focus inline-flex size-11 cursor-pointer items-center justify-center gap-[3px] rounded-md text-fg-muted transition-colors hover:text-fg"
      panelClassName="glass-overlay min-w-48 rounded-xl p-1.5 shadow-lg"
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

function NoUsers({ onCreate }: { onCreate: () => void }) {
  return (
    <EmptyState
      graphic={false}
      title={m.empty.title}
      description={m.empty.message}
      action={
        <Button icon="plus" onClick={onCreate}>
          {m.createButton}
        </Button>
      }
    />
  );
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
 * a search by name or e-mail above; a row opens Edit, the "…" menu holds Edit, Reset password and Disable / Enable.
 */
export function UsersTable({ users, projectNames, actions, loading, onCreate }: UsersTableProps) {
  const [search, setSearch] = useState('');
  const ordered = useMemo(() => byRole(users.filter((u) => matchesText(search, u.name, u.email))), [users, search]);
  const counts = useMemo(() => roleCounts(ordered), [ordered]);
  return (
    <DataTable
      caption={m.tableCaption}
      toolbar={
        <>
          <SearchField value={search} onSearch={(q) => setSearch(q ?? '')} label={m.search} placeholder={m.searchPlaceholder} />
          <span role="status" className="sr-only">{search !== '' && m.found(ordered.length)}</span>
        </>
      }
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
      empty={search === '' ? <NoUsers onCreate={onCreate} /> : <EmptyState graphic={false} title={m.noMatch.title} description={m.noMatch.message} />}
    />
  );
}
