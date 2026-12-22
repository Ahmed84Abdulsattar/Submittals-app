import { formatDateTime } from '@innovo/ui';
import type { CountWithRate, KpiSummary, Rate, StatusGroup } from '@innovo/contracts';
import { categoryLabel } from '../project';
import { kpiMessages as text } from './messages';
import type { TileTarget } from './tile-target';

/** A status letter with the meaning the API sent for it (project data, never hard-coded). */
export interface LedgerCode {
  code: string;
  description?: string;
}

/**
 * One column of the KPI ledger (docs/design/v2-direction.md 14.3): the API's rate first, its count over the base as
 * secondary text. Nothing here is computed: rates, counts and bases are the API's figures, only arranged for display.
 */
export interface LedgerFigure {
  /** Stable hook for e2e tests (`kpi-approved`); the number is `<id>-value`. */
  id: string;
  label: string;
  /** The status letters the figure counts. Empty for Overdue and Late vs plan. */
  codes: readonly LedgerCode[];
  rate: Rate;
  count: number;
  base: number;
  /** Extra parts of the secondary line after "71 of 126" (Excel saved time). */
  extra: readonly string[];
  /** "How is this counted?": the rule in plain words (docs/05 section 10.9, D37). */
  help: string;
  /** Said instead of "0 of 0" when the figure has no base (v4 14.3 Progress). */
  noBase: string;
  /** Register filter behind the figure. */
  open?: TileTarget;
}

export interface Ledger {
  /** Approved leads the ledger (4 of 12 columns, sparkline at its foot). */
  lead: LedgerFigure;
  /** Under review, Revise / rejected, Overdue, Late vs plan (2 columns each). */
  rest: readonly LedgerFigure[];
  /** All latest rows: the base of the summary and the page subtitle (Total is not a tile, 14.3). */
  total: number;
  /** Cumulative approval rate per month, oldest first (the template's own percentage, as the API sent it). */
  trend: readonly (number | null)[];
}

/**
 * The statuses the project counts in a figure, as the API sent them with the distribution (which code is approved is
 * project data). None for a month frozen before the API sent them: the figure then shows no letters and opens nothing.
 */
function codesOf(kpis: KpiSummary, category: StatusGroup | undefined): LedgerCode[] {
  if (category === undefined) return [];
  return kpis.statusDistribution.filter((s) => s.category === category).map((s) => ({ code: s.status, description: s.description }));
}

/** A status figure opens the register on its letters. */
const statusTarget = (codes: readonly LedgerCode[]): TileTarget | undefined =>
  codes.length === 0 ? undefined : { status: codes.map((c) => c.code) };

interface Spec {
  id: string;
  label: string;
  /** The KPI bucket whose statuses the figure counts; none for Overdue and Late vs plan. */
  category?: StatusGroup;
  figure: (k: KpiSummary) => CountWithRate;
  base: (k: KpiSummary) => number;
  help: string;
  noBase?: string;
  open?: TileTarget;
  extra?: (k: KpiSummary) => string[];
}

const SPECS: readonly Spec[] = [
  { id: 'kpi-approved', label: categoryLabel('APPROVED'), category: 'APPROVED', figure: (k) => k.tiles.approved, base: (k) => k.bases.total, help: text.help.approved },
  { id: 'kpi-under-review', label: text.underReviewLabel, category: 'UNDER_REVIEW', figure: (k) => k.tiles.underReview, base: (k) => k.bases.total, help: text.help.underReview },
  { id: 'kpi-revise-rejected', label: text.reviseOrRejected, category: 'REJECTED', figure: (k) => k.tiles.reviseOrRejected, base: (k) => k.bases.total, help: text.help.reviseOrRejected },
  { id: 'kpi-overdue', label: text.overdue, figure: (k) => k.tiles.overdue, base: (k) => k.bases.withConsultant, help: text.help.overdue, noBase: text.noBase.overdue, open: { overdue: true }, extra: (k) => (k.fileLastSavedAt ? [text.excelSaved(formatDateTime(k.fileLastSavedAt))] : []) },
  { id: 'kpi-late-vs-plan', label: text.lateVsPlan, figure: (k) => k.tiles.lateVsPlan, base: (k) => k.bases.notSubmitted, help: text.help.lateVsPlan, noBase: text.noBase.lateVsPlan, open: { lateVsPlan: true } },
];

function figureOf(spec: Spec, kpis: KpiSummary): LedgerFigure {
  const { count, rate } = spec.figure(kpis);
  const codes = codesOf(kpis, spec.category);
  return {
    id: spec.id,
    label: spec.label,
    codes,
    rate,
    count,
    base: spec.base(kpis),
    extra: spec.extra?.(kpis) ?? [],
    help: spec.help,
    noBase: spec.noBase ?? text.noBase.any,
    open: spec.open ?? statusTarget(codes),
  };
}

/** The dashboard ledger of a KPI summary: Approved leads, the four other rates follow; Total is the base. */
export function ledgerOf(kpis: KpiSummary): Ledger {
  const [lead, ...rest] = SPECS.map((spec) => figureOf(spec, kpis));
  return {
    lead: lead as LedgerFigure,
    rest,
    total: kpis.tiles.total,
    trend: kpis.monthlyProgress.months.map((m) => m.cumulativeApprovalRate),
  };
}
