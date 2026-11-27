import type { CountWithRate, KpiSummary, Rate } from '@innovo/contracts';
import { categoryLabel } from '../project';
import { formatSavedShort } from './format';
import { kpiMessages as text } from './messages';
import type { TileTarget } from './summary-tiles';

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
  /** The letters the figure counts; hovering them lights the status lens. Empty for Overdue and Late vs plan. */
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
  /** Register filter behind the figure; none for Late vs plan, which the register cannot filter on. */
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

function codesOf(kpis: KpiSummary, letters: readonly string[]): LedgerCode[] {
  const described = new Map<string, string>(kpis.statusDistribution.map((s) => [s.status, s.description]));
  return letters.map((code) => ({ code, description: described.get(code) }));
}

interface Spec {
  id: string;
  label: string;
  letters: readonly string[];
  figure: (k: KpiSummary) => CountWithRate;
  base: (k: KpiSummary) => number;
  help: string;
  noBase?: string;
  open?: TileTarget;
  extra?: (k: KpiSummary) => string[];
}

const SPECS: readonly Spec[] = [
  { id: 'kpi-approved', label: categoryLabel('APPROVED'), letters: ['A', 'B'], figure: (k) => k.tiles.approved, base: (k) => k.bases.total, help: text.help.approved, open: { status: ['A', 'B'] } },
  { id: 'kpi-under-review', label: text.underReviewLabel, letters: ['UR'], figure: (k) => k.tiles.underReview, base: (k) => k.bases.total, help: text.help.underReview, open: { status: ['UR'] } },
  { id: 'kpi-revise-rejected', label: text.reviseOrRejected, letters: ['C', 'D'], figure: (k) => k.tiles.reviseOrRejected, base: (k) => k.bases.total, help: text.help.reviseOrRejected, open: { status: ['C', 'D'] } },
  { id: 'kpi-overdue', label: text.overdue, letters: [], figure: (k) => k.tiles.overdue, base: (k) => k.bases.withConsultant, help: text.help.overdue, noBase: text.noBase.overdue, open: { overdue: true }, extra: (k) => (k.fileLastSavedAt ? [text.excelSaved(formatSavedShort(k.fileLastSavedAt))] : []) },
  { id: 'kpi-late-vs-plan', label: text.lateVsPlan, letters: [], figure: (k) => k.tiles.lateVsPlan, base: (k) => k.bases.notSubmitted, help: text.help.lateVsPlan, noBase: text.noBase.lateVsPlan },
];

function figureOf(spec: Spec, kpis: KpiSummary): LedgerFigure {
  const { count, rate } = spec.figure(kpis);
  return {
    id: spec.id,
    label: spec.label,
    codes: codesOf(kpis, spec.letters),
    rate,
    count,
    base: spec.base(kpis),
    extra: spec.extra?.(kpis) ?? [],
    help: spec.help,
    noBase: spec.noBase ?? text.noBase.any,
    open: spec.open,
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

/** True when the lens (the hovered or pinned letters) touches one of the figure's letters. */
export function inLens(figure: LedgerFigure, lens: readonly string[] | null): boolean {
  return lens !== null && figure.codes.some((c) => lens.includes(c.code));
}
