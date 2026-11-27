/**
 * Users (admin, ADR-0013 local accounts): grouped by role, Administrator first, each group saying what sets the role
 * apart. Read-only in the sample: creating users and resetting passwords need the real app.
 */
import { h, icon } from '../../core/dom';
import type { DemoUser, Role } from '../../core/data';
import { count } from '../../core/format';
import type { PageDef } from '../../core/router';
import { store } from '../../core/store';
import { card, emptyState, pageHead, pill, searchField } from '../../ui';
import { initialsOf, live } from './common';

const ROLES: readonly Role[] = ['ADMIN', 'TECHNICAL_MANAGER', 'ENGINEER', 'VIEWER'];
const ROLE_NAME: Readonly<Record<Role, string>> = { ADMIN: 'Administrator', TECHNICAL_MANAGER: 'Technical Manager', ENGINEER: 'Engineer', VIEWER: 'Viewer' };
const ROLE_SUMMARY: Readonly<Record<Role, string>> = {
  ADMIN: 'manages users, projects and month-end',
  TECHNICAL_MANAGER: 'can correct log data',
  ENGINEER: 'uploads logs, adds comments and issues',
  VIEWER: 'reads every screen',
};
const MAX_CHIPS = 3;

function projectsCell(u: DemoUser): HTMLElement {
  if (u.role === 'ADMIN') return h('span', { class: 'b-sub' }, 'All projects');
  if (u.projectIds.length === 0) return h('span', { class: 'b-sub' }, 'None');
  const codes = u.projectIds.map((id) => store.data.projects.find((p) => p.id === id)?.code ?? id);
  const more = codes.length - MAX_CHIPS;
  return h('span', { class: 'b-chips' }, codes.slice(0, MAX_CHIPS).map((c) => h('span', { class: 'b-chip' }, c)), more > 0 ? h('span', { class: 'b-chip' }, `+${more}`) : null);
}

function userRow(u: DemoUser): HTMLElement {
  return h('tr', null,
    h('td', null, h('div', { class: 'b-user' },
      h('span', { class: 'b-avatar', 'aria-hidden': 'true' }, initialsOf(u.name)),
      h('span', { class: 'b-user-text' }, h('strong', null, u.name), h('span', { class: 'b-sub' }, u.email)),
      u.status === 'DISABLED' ? pill('Disabled', 'neutral', 'ban') : null)),
    h('td', null, projectsCell(u)));
}

export const usersPage: PageDef = {
  path: 'users',
  title: 'Users',
  render: (ctx) => {
    let search = '';
    const host = h('div');
    const paint = () => {
      const needle = search.trim().toLowerCase();
      const users = store.data.users
        .filter((u) => needle === '' || `${u.name} ${u.email}`.toLowerCase().includes(needle))
        .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
      if (users.length === 0) {
        host.replaceChildren(emptyState({ title: store.data.users.length === 0 ? 'No users yet' : 'No users match', text: 'Try another name or e-mail.' }));
        return;
      }
      const body = ROLES.flatMap((role) => {
        const group = users.filter((u) => u.role === role);
        if (group.length === 0) return [];
        return [
          h('tr', { class: 'b-group-row' }, h('th', { colspan: '2', scope: 'rowgroup' }, `${ROLE_NAME[role]} · ${ROLE_SUMMARY[role]} · ${count(group.length)} ${group.length === 1 ? 'user' : 'users'}`)),
          ...group.map(userRow),
        ];
      });
      host.replaceChildren(h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Users' },
        h('table', { class: 'table b-users-table' }, h('caption', { class: 'sr-only' }, 'Users'),
          h('thead', { class: 'ui-thead' }, h('tr', null, h('th', { scope: 'col' }, 'User'), h('th', { scope: 'col' }, 'Projects'))),
          h('tbody', null, body))));
    };
    live(ctx, () => {
      paint();
      return [
        pageHead({ title: 'Users', lead: 'Local accounts: an administrator creates each user with an @innovogroup.com e-mail.' }),
        h('p', { class: 'b-note' }, icon('lock', 16), 'Read-only in this sample. In the app an administrator adds users, resets passwords and disables accounts here.'),
        h('div', { class: 'b-search-row b-narrow' }, searchField({ label: 'Search users', placeholder: 'Search name or e-mail', onInput: (v) => { search = v; paint(); } })),
        card({ flush: true, class: 'b-table-card', body: host }),
      ];
    });
  },
};
