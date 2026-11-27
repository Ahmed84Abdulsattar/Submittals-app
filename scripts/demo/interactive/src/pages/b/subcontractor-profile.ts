/**
 * A subcontractor's page (D42): their figures across projects, a By project table (choose a project to focus the
 * figures, the monthly chart and the records on it), the monthly progress and their latest submittals.
 */
import { subcontractorKey, type KpiTiles, type MonthlyProgress, type SubcontractorProfile } from '@innovo/domain';
import { h } from '../../core/dom';
import { count, date, pct } from '../../core/format';
import { activeProjects, projectById, registerRows, subcontractorProfile, type RegisterRow } from '../../core/kpi';
import { hrefOf, navigate, type PageContext } from '../../core/router';
import { store } from '../../core/store';
import { card, chartOrTable, dataTable, emptyState, progressChart, statusChip, type Column } from '../../ui';
import { backLink, live, logSwitch, projectLabel, strip, tilesBand } from './common';

interface ProjectLine {
  readonly projectId: string;
  readonly kpis: SubcontractorProfile['totals'];
}

function byProjectTable(profile: SubcontractorProfile, focus: string | null, onPick: (id: string | null) => void): HTMLElement {
  const num = (key: 'total' | 'approved' | 'underReview' | 'reviseOrRejected' | 'overdue', label: string, optional = false): Column<ProjectLine> => ({
    key, label, align: 'end', optional, render: (r) => count(r.kpis[key]), sort: (r) => r.kpis[key],
  });
  const table = dataTable<ProjectLine>({
    caption: 'Their figures per project',
    rows: profile.projects.map((p) => ({ projectId: p.projectId, kpis: p.kpis })),
    rowKey: (r) => r.projectId,
    selectedKey: focus,
    columns: [
      { key: 'project', label: 'Project', render: (r) => { const p = projectById(r.projectId); return p ? projectLabel(p) : r.projectId; }, sort: (r) => r.projectId },
      num('total', 'Total'),
      num('approved', 'Approved'),
      num('underReview', 'Under review', true),
      num('reviseOrRejected', 'Revise / rejected'),
      num('overdue', 'Overdue', true),
      { key: 'rate', label: 'Approval rate', align: 'end', render: (r) => pct(r.kpis.approvalRate), sort: (r) => r.kpis.approvalRate ?? -1 },
      { key: 'go', label: '', width: '2.5rem', render: () => h('span', { class: 'b-chev', 'aria-hidden': 'true' }, '›') },
    ],
    empty: { title: 'No submittals of this subcontractor in this log.' },
    onRowClick: (r) => onPick(r.projectId === focus ? null : r.projectId),
  });
  return card({
    title: 'By project',
    subtitle: focus === null ? 'Choose a project to see their figures and records on it.' : 'Choose the project again to see all projects.',
    flush: false,
    body: table.el,
  });
}

function progressCard(progress: MonthlyProgress, scopeName: string): HTMLElement {
  const points = progress.months.map((m) => ({ month: m.month, submitted: m.submitted, approved: m.approved, cumulativeApprovalRate: m.cumulativeApprovalRate }));
  const table = () => dataTable({
    caption: 'Monthly progress',
    rows: progress.months,
    rowKey: (m) => m.month,
    pageSize: 12,
    dense: true,
    columns: [
      { key: 'm', label: 'Month', render: (m) => m.month },
      { key: 's', label: 'Submitted', align: 'end', render: (m) => count(m.submitted) },
      { key: 'a', label: 'Approved', align: 'end', render: (m) => count(m.approved) },
      { key: 'c', label: 'Cumulative approval', align: 'end', render: (m) => pct(m.cumulativeApprovalRate) },
    ],
  }).el;
  const sw = chartOrTable(() => progressChart(points), table, 'Monthly progress');
  return card({ title: `Monthly progress · ${scopeName}`, subtitle: 'Every revision, as the template counts it.', actions: sw.actions, body: sw.body });
}

function recordsCard(key: string, projectIds: readonly string[], scopeName: string): HTMLElement {
  const logType = store.view.logType;
  const rows: RegisterRow[] = projectIds.flatMap((id) => {
    const p = projectById(id);
    return p ? registerRows(p) : [];
  }).filter((r) => r.ev.revisionState === 'L' && r.row.data.logType === logType && subcontractorKey(r.row.data.subcontractor) === key);
  const table = dataTable<RegisterRow>({
    caption: `Their submittals · ${scopeName}`,
    rows,
    rowKey: (r) => `${r.project.id}:${r.row.id}`,
    pageSize: 15,
    initialSort: { key: 'ref', dir: 'asc' },
    columns: [
      { key: 'ref', label: 'Submittal Ref. No.', render: (r) => h('div', { class: 'b-ref' }, h('strong', null, r.row.data.submittalRef), h('span', { class: 'b-rev' }, `R${r.row.data.rev}`)), sort: (r) => r.row.data.submittalRef },
      { key: 'project', label: 'Project', optional: projectIds.length === 1, render: (r) => r.project.code, sort: (r) => r.project.code },
      { key: 'status', label: 'Status', render: (r) => statusChip(r.ev.status, 'sm'), sort: (r) => r.ev.status },
      { key: 'title', label: 'Title / description', optional: true, render: (r) => r.row.data.title ?? r.row.data.materialDescription ?? '–' },
      { key: 'disc', label: 'Disc.', optional: true, render: (r) => r.ev.classification.discipline, sort: (r) => r.ev.classification.discipline },
      { key: 'dates', label: 'Submitted · returned', render: (r) => `${date(r.row.data.dateSubmitted)} · ${date(r.row.data.dateReturned)}`, sort: (r) => r.row.data.dateSubmitted },
      { key: 'overdue', label: 'Overdue', align: 'end', render: (r) => count(r.ev.overdueDays), sort: (r) => r.ev.overdueDays },
    ],
    empty: { title: 'No submittals here', text: 'Try another log.' },
    onRowClick: (r) => navigate('register', { project: r.project.id, log: logType, open: r.row.id }),
  });
  return card({ title: `Their submittals · ${scopeName}`, subtitle: 'Latest revisions. Open one to see it in the register.', flush: false, body: table.el });
}

function header(profile: SubcontractorProfile): HTMLElement {
  const others = profile.aliases.filter((a) => a !== profile.name);
  return h('header', { class: 'b-detail-head' },
    h('p', { class: 'eyebrow' }, 'Subcontractor'),
    h('h1', { class: 'page-title' }, profile.name),
    strip([
      ['Projects', count(profile.projects.length)],
      ['Latest submittals', count(profile.totals.total)],
      ['Approval rate', pct(profile.totals.approvalRate)],
      ['Also written as', others.length > 0 ? others.join(' · ') : '–'],
    ], 'Subcontractor summary'));
}

export function renderProfile(ctx: PageContext, key: string): void {
  let focus = ctx.route.query.get('on');
  const scopeProject = ctx.route.query.get('project');
  let redraw = (): void => undefined;
  redraw = live(ctx, () => {
    const back = backLink(hrefOf('subcontractors', { project: scopeProject, log: store.view.logType }), 'Subcontractors');
    const profile = subcontractorProfile(key, { projectId: scopeProject, logType: store.view.logType });
    const logRow = h('div', { class: 'toolbar' }, h('div', { class: 'field-wrap' }, h('span', { class: 'field-label' }, 'Log'),
      logSwitch(() => { ctx.setQuery({ log: store.view.logType, on: null }); focus = null; redraw(); })));
    if (profile === null) {
      return [back, logRow, emptyState({ title: 'Subcontractor not found', text: 'No submittal in this log names this subcontractor. Try another log or go back to the list.', icon: 'subcontractors' })];
    }
    const focused = profile.projects.find((p) => p.projectId === focus) ?? null;
    if (focused === null) focus = null;
    const tiles: KpiTiles = focused?.tiles ?? profile.tiles;
    const progress = focused
      ? (profile.progressByProject.find((p) => p.projectId === focused.projectId)?.monthlyProgress ?? profile.monthlyProgress)
      : profile.monthlyProgress;
    const focusName = focused ? (projectById(focused.projectId)?.name ?? focused.projectId) : 'All projects';
    const ids = focused ? [focused.projectId] : profile.projects.map((p) => p.projectId).filter((id) => activeProjects().some((p) => p.id === id));
    return [
      back,
      header(profile),
      logRow,
      h('p', { class: 'b-scope', 'aria-live': 'polite' }, focused ? `Showing ${focusName}` : 'Showing all projects'),
      tilesBand(tiles, { trend: progress.months.map((m) => m.cumulativeApprovalRate) }),
      byProjectTable(profile, focus, (id) => { focus = id; ctx.setQuery({ on: id }); redraw(); }),
      progressCard(progress, focusName),
      recordsCard(key, ids, focusName),
    ];
  });
}
