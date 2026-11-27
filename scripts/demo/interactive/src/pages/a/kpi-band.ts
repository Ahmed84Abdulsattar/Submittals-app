/** The dashboard's KPI band: % first, count second; "How is this counted?" with the app's wording (shared/kpi/messages.ts). */
import type { KpiSummary, MonthlyProgress } from '@innovo/domain';
import { h } from '../../core/dom';
import { count, dateTime, pctNumber } from '../../core/format';
import { navigate } from '../../core/router';
import { kpiBand, sparkline, type KpiTileSpec } from '../../ui';

export const HELP = {
  approved: 'Approved = A + B, out of all latest revisions, including not submitted (NS) and E. Superseded (S) and terminated (X) revisions are not counted.',
  underReview: 'Under review = UR: submitted with no consultant code yet, out of all latest revisions.',
  reviseOrRejected: 'Revise / rejected = C + D, out of all latest revisions. This is the rejection rate, compared with the project target.',
  overdue: 'Overdue Days above zero, read from the Excel as it was last saved, out of the latest revisions submitted and not yet returned.',
  lateVsPlan: 'Not submitted (NS) latest revisions whose Planned Submission Date has passed today, out of all not-submitted rows.',
} as const;

function help(text: string, open: () => void): HTMLElement {
  return h('div', null, h('p', null, text),
    h('button', { type: 'button', class: 'link-btn', on: { click: open } }, 'Open these in the register'));
}

const of = (n: number, base: number, none: string): string => (base === 0 ? none : `${count(n)} of ${count(base)}`);

export function dashboardKpis(
  k: KpiSummary,
  progress: MonthlyProgress,
  opts: { readonly projectId: string | null; readonly logType: string; readonly fileSavedAt: string | null },
): HTMLElement {
  const reg = (extra: Record<string, string>) => () =>
    navigate('register', { project: opts.projectId ?? undefined, log: opts.logType, state: 'L', ...extra });
  const t = k.tiles;
  const trend = progress.months.map((m) => m.cumulativeApprovalRate);
  const tiles: KpiTileSpec[] = [
    {
      label: 'Approved', lead: true, percent: true, value: pctNumber(t.approved.rate), statuses: ['A', 'B'],
      detail: of(t.approved.count, t.total, 'No submittals'), help: help(HELP.approved, reg({ status: 'A,B' })),
      extra: trend.some((v) => v !== null)
        ? h('div', { class: 'kpi-trend' }, sparkline(trend, 'Cumulative approval, last 12 months'), h('span', null, '12-month trend'))
        : null,
    },
    { label: 'Under review', percent: true, value: pctNumber(t.underReview.rate), statuses: ['UR'], detail: of(t.underReview.count, t.total, 'No submittals'), help: help(HELP.underReview, reg({ status: 'UR' })) },
    { label: 'Revise / rejected', percent: true, value: pctNumber(t.reviseOrRejected.rate), statuses: ['C', 'D'], detail: of(t.reviseOrRejected.count, t.total, 'No submittals'), help: help(HELP.reviseOrRejected, reg({ status: 'C,D' })) },
    {
      label: 'Overdue', percent: true, value: pctNumber(t.overdue.rate), detail: of(t.overdue.count, k.bases.withConsultant, 'No open submittals'),
      note: opts.fileSavedAt ? `Excel saved ${dateTime(opts.fileSavedAt)}` : null, help: help(HELP.overdue, reg({ overdue: '1' })),
    },
    { label: 'Late vs plan', percent: true, value: pctNumber(t.lateVsPlan.rate), detail: of(t.lateVsPlan.count, k.bases.notSubmitted, 'Nothing left to submit'), help: help(HELP.lateVsPlan, reg({ status: 'NS' })) },
  ];
  return kpiBand(tiles);
}
