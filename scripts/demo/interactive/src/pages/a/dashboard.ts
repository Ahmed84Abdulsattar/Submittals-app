/**
 * Dashboard: portfolio (All projects) or one project. Project filter, log switch (SD / MS / AB), date and discipline
 * filters; every chart re-renders from @innovo/domain on change. State lives in the URL (?project=&log=&from=&d=).
 */
import { addMonths, type DateRange, type LogType } from '@innovo/domain';
import { h, keepFocus } from '../../core/dom';
import { LOG_LABELS, monthLong, pct } from '../../core/format';
import { activeProjects, kpiSummary, kpisByProject, monthlyProgress, projectById, TODAY } from '../../core/kpi';
import { navigate, type PageContext, type PageDef } from '../../core/router';
import { store } from '../../core/store';
import { emptyState, grid, mosaicBanner, projectBanner, segmented, select, toolbar } from '../../ui';
import {
  breakdownCard, latestLine, progressCard, projectFactsCard, projectsCard, rejectionCard, statusByGroupCard, statusSplitCard,
} from './dashboard-cards';
import { dashboardKpis } from './kpi-band';

const DATE_OPTIONS = [
  { value: '', label: 'Any date' },
  { value: '3', label: 'Last 3 months' },
  { value: '6', label: 'Last 6 months' },
  { value: '12', label: 'Last 12 months' },
] as const;

interface DashState {
  projectId: string | null;
  logType: LogType;
  months: string;
  discipline: string;
}

function rangeOf(months: string): DateRange | undefined {
  if (!months) return undefined;
  return { from: `${addMonths(TODAY.slice(0, 7), -Number(months))}${TODAY.slice(7)}`, to: TODAY };
}

function lastSaved(projectIds: readonly string[], logType: LogType): string | null {
  const times = projectIds.flatMap((id) => projectById(id)?.files.filter((f) => f.status === 'ACTIVE' && f.logType === logType).map((f) => f.lastModified) ?? []);
  return times.sort()[0] ?? null;
}

function filters(st: DashState, set: (patch: Partial<DashState>) => void): HTMLElement {
  const projects = activeProjects();
  const disciplines = [...new Set(projects.flatMap((p) => p.settings.disciplines.map((d) => d.code)))];
  return toolbar(
    select({ label: 'Project', value: st.projectId ?? '', onChange: (v) => set({ projectId: v || null }),
      options: [{ value: '', label: 'All projects' }, ...projects.map((p) => ({ value: p.id, label: `${p.name} (${p.code})` }))] }),
    h('div', { class: 'field-wrap' }, h('span', { class: 'field-label', id: 'log-label' }, 'Log'),
      segmented({ label: 'Log', value: st.logType, onChange: (v) => set({ logType: v }),
        options: (['SD', 'MS', 'AB'] as const).map((t) => ({ value: t, label: LOG_LABELS[t] })) })),
    select({ label: 'Date submitted', value: st.months, onChange: (v) => set({ months: v }), options: DATE_OPTIONS }),
    select({ label: 'Discipline', value: st.discipline, onChange: (v) => set({ discipline: v }),
      options: [{ value: '', label: 'All disciplines' }, ...disciplines.map((d) => ({ value: d, label: d }))] }),
  );
}

function render(ctx: PageContext, st: DashState, set: (patch: Partial<DashState>) => void): void {
  const project = st.projectId ? projectById(st.projectId) : undefined;
  const filter = { disciplines: st.discipline ? [st.discipline] : undefined, dateRange: rangeOf(st.months) };
  const q = { projectId: st.projectId, logType: st.logType, filter };
  const k = kpiSummary(q);
  const progress = monthlyProgress(q);
  const ids = project ? [project.id] : activeProjects().map((p) => p.id);
  const reportMonth = monthLong(TODAY.slice(0, 7)).toUpperCase();
  const meta = [project ? `${project.client ?? ''} · ` : `${activeProjects().length} active projects · `, h('strong', null, LOG_LABELS[st.logType]), ` · ${latestLine(k)} · Times in UTC`];
  const banner = project
    ? projectBanner(project, { tags: [project.code.toUpperCase(), reportMonth], title: project.name, meta })
    : mosaicBanner({ tags: ['ALL PROJECTS', reportMonth], title: 'Portfolio', meta },
        activeProjects().map((p) => ({ code: p.code, name: p.name, photo: p.photo, onOpen: () => set({ projectId: p.id }) })));
  const openProject = (id: string) => set({ projectId: id });
  const byProject = kpisByProject({ logType: st.logType, filter });
  const rejectionRows = project
    ? [{ label: project.name, rate: k.rejection.rate, target: project.rejectionTarget }]
    : byProject.map((x) => ({ label: x.project.name, rate: x.summary.rejection.rate, target: x.project.rejectionTarget }));
  const body = k.tiles.total === 0
    ? [emptyState({ title: `No ${LOG_LABELS[st.logType]} submittals here`, icon: 'register', text: project ? `${project.name} has no rows in this log${st.months || st.discipline ? ' for these filters' : ''}. Try another log or clear the filters.` : 'Try another log or clear the filters.' })]
    : [
        grid('2-1', project ? projectFactsCard(project, st.logType) : projectsCard(byProject, LOG_LABELS[st.logType], openProject), statusSplitCard(k)),
        grid('1-2', rejectionCard(k, rejectionRows), statusByGroupCard(k.statusByGroup)),
        grid('2', breakdownCard('By discipline', "Out of each discipline's latest revisions.", k.byDiscipline),
          breakdownCard('By category', "Out of each category's latest revisions.", k.byCategory, { limit: 9 })),
        grid('2', breakdownCard('By subcontractor', 'Latest revisions per subcontractor (spellings merged).', k.bySubcontractor, { limit: 6, onBar: (b) => navigate(`subcontractors/${encodeURIComponent(b.key)}`) }),
          st.logType === 'MS' ? breakdownCard('By group', "Out of each group's latest revisions.", k.byGroup) : breakdownCard('By location', 'Location 2 of the latest Shop Drawing rows.', k.byLocation2)),
        progressCard(progress, () => navigate('progress', { project: st.projectId ?? undefined, log: st.logType })),
        k.clearCopyReminders > 0 ? h('p', { class: 'card-note center' }, `${k.clearCopyReminders} approved-as-noted (B) drawings still need a clear copy.`) : null,
      ];
  ctx.root.replaceChildren(h('div', { class: 'page dashboard' }, banner,
    dashboardKpis(k, progress, { projectId: st.projectId, logType: st.logType, fileSavedAt: lastSaved(ids, st.logType) }),
    filters(st, set),
    h('p', { class: 'sr-only', 'aria-live': 'polite' }, `${project ? project.name : 'All projects'}, ${LOG_LABELS[st.logType]}: approval ${pct(k.approvalRate)}`),
    ...body));
}

export const dashboardPage: PageDef = {
  path: 'dashboard',
  title: 'Dashboard',
  render(ctx) {
    const q = ctx.route.query;
    const fromUrl = ctx.route.params[0] ?? q.get('project');
    const log = q.get('log');
    const st: DashState = {
      projectId: fromUrl && projectById(fromUrl)?.status === 'ACTIVE' ? fromUrl : fromUrl === '' ? null : store.view.projectId,
      logType: log === 'SD' || log === 'MS' || log === 'AB' ? log : store.view.logType,
      months: q.get('from') ?? '',
      discipline: q.get('d') ?? '',
    };
    if (st.projectId && projectById(st.projectId)?.status !== 'ACTIVE') st.projectId = null;
    const set = (patch: Partial<DashState>) => {
      Object.assign(st, patch);
      ctx.setQuery({ project: st.projectId, log: st.logType, from: st.months || null, d: st.discipline || null });
      keepFocus(ctx.root, () => render(ctx, st, set));
      if ('projectId' in patch || 'logType' in patch) store.setView({ projectId: st.projectId, logType: st.logType });
    };
    ctx.watch((kind) => {
      const moved = store.view.projectId !== st.projectId || store.view.logType !== st.logType;
      if (kind === 'view' && !moved) return;
      st.projectId = store.view.projectId && projectById(store.view.projectId)?.status === 'ACTIVE' ? store.view.projectId : null;
      st.logType = store.view.logType;
      keepFocus(ctx.root, () => render(ctx, st, set));
    });
    render(ctx, st, set);
  },
};
