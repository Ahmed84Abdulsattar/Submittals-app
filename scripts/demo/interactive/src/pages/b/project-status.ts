/** Project status pill and the one status action (Approve, Archive or Activate) with the app's wording. */
import { h, icon } from '../../core/dom';
import type { DemoProject, ProjectStatus } from '../../core/data';
import { store } from '../../core/store';
import { button, openDialog, toast } from '../../ui';

export const STATUS_NAME: Readonly<Record<ProjectStatus, string>> = { ACTIVE: 'Active', PENDING: 'Pending', ARCHIVED: 'Archived' };

export function projectStatusPill(status: ProjectStatus): HTMLElement {
  const glyph = status === 'ACTIVE' ? 'check-circle' : status === 'PENDING' ? 'clock' : 'lock';
  return h('span', { class: 'b-proj-status', dataset: { status } }, icon(glyph, 14), STATUS_NAME[status]);
}

export const membersOf = (p: DemoProject): number => store.data.users.filter((u) => u.role !== 'ADMIN' && u.projectIds.includes(p.id)).length;

type Kind = 'approve' | 'archive' | 'activate';
const actionOf = (p: DemoProject): Kind => (p.status === 'PENDING' ? 'approve' : p.status === 'ACTIVE' ? 'archive' : 'activate');

/** The project's one status action (Approve, Archive or Activate), asked in a dialog with the app's wording. */
export function statusAction(p: DemoProject): HTMLButtonElement {
  const kind = actionOf(p);
  const label = { approve: 'Approve', archive: 'Archive', activate: 'Activate' }[kind];
  return button(label, {
    variant: kind === 'approve' ? 'primary' : 'secondary',
    icon: kind === 'archive' ? 'lock' : 'check',
    onClick: () => {
      const members = membersOf(p);
      const body = kind === 'archive'
        ? `${p.name} will be hidden from the dashboards and become read-only. Its files and submittals are kept, and you can activate it again.`
        : kind === 'activate'
          ? `${p.name} will appear on the dashboards again and can be changed.`
          : members === 0
            ? `${p.name} will appear on the dashboards. Only administrators can see it until you choose its members.`
            : `${p.name} will appear on the dashboards for ${members} ${members === 1 ? 'member' : 'members'} and the administrators.`;
      openDialog({
        title: { approve: 'Approve this project?', archive: 'Archive this project?', activate: 'Activate this project?' }[kind],
        body: h('p', null, body),
        actions: (close) => [
          button('Cancel', { onClick: close }),
          button(label, { variant: kind === 'archive' ? 'danger' : 'primary', onClick: () => {
            store.update((d) => { const t = d.projects.find((x) => x.id === p.id); if (t) t.status = kind === 'archive' ? 'ARCHIVED' : 'ACTIVE'; });
            close();
            toast({ approve: 'Project approved', archive: 'Project archived', activate: 'Project activated' }[kind]);
          } }),
        ],
      });
    },
  });
}
