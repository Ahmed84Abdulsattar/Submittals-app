/**
 * Subcontractors (D42): the KPI band (percentages, Approved leads) and the league table of counts per subcontractor
 * for one log, across every project unless one is chosen. Counts as in Excel plus the approval rate; a row opens the
 * subcontractor's page. Every figure comes from core/kpi (@innovo/domain).
 */
import type { LogType, SubcontractorDirectoryEntry } from '@innovo/domain';
import { h } from '../../core/dom';
import { count, pct } from '../../core/format';
import { activeProjects, kpiSummary, logTypesOf, monthlyProgress, subcontractors } from '../../core/kpi';
import { navigate, type PageContext, type PageDef } from '../../core/router';
import { store } from '../../core/store';
import { card, dataTable, emptyState, pageHead, searchField, select, toast, toolbar, type Column } from '../../ui';
import { live, logSwitch, savedNoteOf, tilesBand } from './common';
import { renderProfile } from './subcontractor-profile';

const NONE = '(none)';

interface Ranked {
  readonly rank: number;
  readonly row: SubcontractorDirectoryEntry;
}

/** Approved / revise / under review as an 8 px bar: geometry of the domain's counts only, the counts are in the columns. */
export function distributionBar(r: { approved: number; reviseOrRejected: number; underReview: number; total: number }): HTMLElement {
  const label = `Approved ${count(r.approved)} · Revise / rejected ${count(r.reviseOrRejected)} · Under review ${count(r.underReview)} · of ${count(r.total)}`;
  const segs = [
    { n: r.approved, cls: 'ab' },
    { n: r.reviseOrRejected, cls: 'cd' },
    { n: r.underReview, cls: 'ur' },
  ].filter((x) => x.n > 0 && r.total > 0);
  return h('span', { class: 'b-dist', role: 'img', 'aria-label': label, title: label },
    segs.map((x) => h('span', { class: ['b-dist-seg', `fill-${x.cls}`], style: `width:${(x.n / r.total) * 100}%` })));
}

function columns(acrossProjects: boolean): Column<Ranked>[] {
  const num = (key: keyof SubcontractorDirectoryEntry, label: string): Column<Ranked> => ({
    key, label, align: 'end', render: (r) => count(r.row[key] as number), sort: (r) => r.row[key] as number,
  });
  const cols: (Column<Ranked> | null)[] = [
    { key: 'rank', label: 'Rank', width: '4rem', render: (r) => h('span', { class: 'b-rank' }, String(r.rank)), sort: (r) => r.rank },
    {
      key: 'name', label: 'Subcontractor', sort: (r) => r.row.name.toLowerCase(),
      render: (r) => h('div', { class: 'b-sub-name' }, h('strong', null, r.row.name), distributionBar(r.row)),
    },
    acrossProjects ? { ...num('projectCount', 'Projects'), optional: true } : null,
    num('total', 'Total'),
    num('approved', 'Approved'),
    { ...num('underReview', 'Under review'), optional: true },
    num('reviseOrRejected', 'Revise / rejected'),
    { ...num('overdue', 'Overdue'), optional: true },
    { key: 'approvalRate', label: 'Approval rate', align: 'end', render: (r) => pct(r.row.approvalRate), sort: (r) => r.row.approvalRate ?? -1 },
    { key: 'go', label: '', width: '2.5rem', render: (r) => (r.row.key === NONE ? null : h('span', { class: 'b-chev', 'aria-hidden': 'true' }, '›')) },
  ];
  return cols.filter((c): c is Column<Ranked> => c !== null);
}

/** League order: most to revise first (the question a Technical Manager asks here), ties by name. */
function ranked(rows: readonly SubcontractorDirectoryEntry[]): Ranked[] {
  return [...rows]
    .sort((a, b) => b.reviseOrRejected - a.reviseOrRejected || a.name.localeCompare(b.name))
    .map((row, i) => ({ rank: i + 1, row }));
}

function projectSelect(value: string | null, onChange: (id: string | null) => void): HTMLElement {
  return select({
    label: 'Project',
    value: value ?? '',
    options: [{ value: '', label: 'All projects' }, ...activeProjects().map((p) => ({ value: p.id, label: `${p.code} ${p.name}` }))],
    onChange: (v) => onChange(v === '' ? null : v),
  });
}

function renderLeague(ctx: PageContext): void {
  let projectId = ctx.route.query.get('project');
  let search = ctx.route.query.get('q') ?? '';
  const tableHost = h('div');
  const logs = (): LogType[] => {
    const list = projectId === null ? activeProjects() : activeProjects().filter((p) => p.id === projectId);
    return [...new Set(list.flatMap(logTypesOf))];
  };

  const paintTable = (all: readonly Ranked[]) => {
    const needle = search.trim().toLowerCase();
    const rows = all.filter((r) => needle === '' || r.row.name.toLowerCase().includes(needle));
    const table = dataTable<Ranked>({
      columns: columns(projectId === null),
      rows,
      rowKey: (r) => r.row.key,
      caption: 'Subcontractors',
      empty: all.length === 0
        ? { title: 'No subcontractors yet', text: 'Import the engineering log to load them.' }
        : { title: 'No subcontractors match', text: 'Try a different search or clear the filters.' },
      onRowClick: (r) => {
        if (r.row.key === NONE) toast('Rows without a subcontractor have no page of their own.', 'info');
        else navigate(`subcontractors/${encodeURIComponent(r.row.key)}`, { project: projectId, log: store.view.logType });
      },
    });
    tableHost.replaceChildren(card({ flush: true, class: 'b-table-card', body: table.el }));
  };

  let redraw = (): void => undefined;
  redraw = live(ctx, () => {
    const logType = store.view.logType;
    if (activeProjects().length === 0) {
      return [pageHead({ title: 'Subcontractors' }), emptyState({ title: 'No projects yet', text: 'Import a log on the Import page to see subcontractors.', icon: 'subcontractors' })];
    }
    const q = { projectId, logType };
    const k = kpiSummary(q);
    const all = ranked(subcontractors(q));
    const scopeName = projectId === null ? 'All projects' : (activeProjects().find((p) => p.id === projectId)?.name ?? 'Project');
    const rerender = () => {
      ctx.setQuery({ project: projectId, log: store.view.logType });
      redraw();
    };
    const filters = toolbar(
      projectSelect(projectId, (id) => { projectId = id; rerender(); }),
      h('div', { class: 'field-wrap' }, h('span', { class: 'field-label' }, 'Log'), logSwitch(() => rerender(), logs())),
    );
    const searchBox = searchField({
      label: 'Search subcontractors',
      placeholder: 'Search name',
      value: search,
      onInput: (v) => { search = v; ctx.setQuery({ q: v }); paintTable(all); },
    });
    paintTable(all);
    return [
      pageHead({ title: 'Subcontractors', lead: `${scopeName} · ${count(k.tiles.total)} latest ${k.tiles.total === 1 ? 'submittal' : 'submittals'}` }),
      card({ flush: true, class: 'b-filters', body: [filters, h('div', { class: 'b-search-row' }, searchBox)] }),
      tilesBand(k.tiles, {
        bases: k.bases,
        trend: monthlyProgress(q).months.map((m) => m.cumulativeApprovalRate),
        savedNote: savedNoteOf(projectId === null ? activeProjects() : activeProjects().filter((p) => p.id === projectId), logType),
      }),
      tableHost,
    ];
  });
}

export const subcontractorsPage: PageDef = {
  path: 'subcontractors',
  title: 'Subcontractors',
  render: (ctx) => {
    const log = ctx.route.query.get('log');
    if (log === 'SD' || log === 'MS' || log === 'AB') store.setView({ logType: log });
    const key = ctx.route.params[0];
    if (key !== undefined) renderProfile(ctx, key);
    else renderLeague(ctx);
  },
};
