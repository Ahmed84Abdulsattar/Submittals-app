import type { KpiCategory, RevisionState, Status } from '../codes';
import type { IsoDate, IsoMonth } from '../dates';
import type { OverdueAge } from '../rules/overdue-age';

/**
 * KPI result shapes v2 (docs/05 §5, §10.9; docs/02 §5b). Rates are unrounded fractions 0..1; a rate with a zero base is
 * `null` (the UI shows "–", never 0 % or 100 %). The UI only formats (CONTRIBUTING.md 4.6).
 * Summary shapes carry a rate next to every count; detailed shapes carry counts plus only the rates the template shows.
 */
export type Rate = number | null;

export interface CountWithRate {
  readonly count: number;
  readonly rate: Rate;
}

/** Denominators of the summary rates (latest rows only). */
export interface RateBases {
  /** All latest (L) rows incl. NS and E — base of approved / under review / revise / status shares (Q8). */
  readonly total: number;
  /** Latest rows submitted and not returned (Date Submitted, no Date Returned) — base of overdue (D13). */
  readonly withConsultant: number;
  /** Latest rows with status NS — base of late vs plan. */
  readonly notSubmitted: number;
}

/** The summary tiles. Total is a count only (it is the base of the others). */
export interface KpiTiles {
  readonly total: number;
  /** A + B; rate = approval rate. */
  readonly approved: CountWithRate;
  /** UR. */
  readonly underReview: CountWithRate;
  /** C + D; rate = rejection rate. */
  readonly reviseOrRejected: CountWithRate;
  /** Overdue Days > 0, ÷ withConsultant. */
  readonly overdue: CountWithRate;
  /** NS with submission delay > 0, ÷ notSubmitted. */
  readonly lateVsPlan: CountWithRate;
}

/** Rejection rate vs the project's target (D3). Portfolio: target null when the projects' targets differ. */
export interface RejectionVsTarget {
  readonly rate: Rate;
  readonly target: number | null;
  /** rate < target (strictly); null when rate or target is unknown. */
  readonly met: boolean | null;
}

export interface StatusShare {
  readonly status: Status;
  readonly description: string;
  readonly count: number;
  /** ÷ the population's total (all latest rows, or the group's total in status by group). */
  readonly rate: Rate;
}

/** A share of the status distribution with the KPI bucket the project puts the status in (its status codes). */
export interface StatusDistributionShare extends StatusShare {
  /** Which figure the status counts in (A and B: Approved in unified v1). Absent in months frozen before 22 Dec 2026. */
  readonly category?: KpiCategory | undefined;
}

/** One 100 %-stacked bar (discipline, group, category, subcontractor, Location 2). Rates ÷ the bar's total. */
export interface BreakdownBar {
  readonly key: string;
  readonly label: string;
  readonly total: number;
  readonly approved: CountWithRate;
  readonly underReview: CountWithRate;
  readonly reviseOrRejected: CountWithRate;
  readonly notSubmitted: CountWithRate;
  /** E, TR and anything else outside the four buckets above. */
  readonly other: CountWithRate;
  /** Rate ÷ `withConsultant` (same base as the Overdue tile). */
  readonly overdue: CountWithRate;
  /** The bar's latest rows submitted and not returned. */
  readonly withConsultant: number;
}

/** One line of the template's Dashboard tables: the latest rows by status (all 8, settings order), as the Excel counts them. */
export interface StatusTableRow {
  readonly total: number;
  readonly statuses: readonly StatusShare[];
  /** Null only in months frozen before 16 Dec 2026. */
  readonly overdue: number | null;
  /** "% Approved": (A + B) ÷ total; null for an empty line (blank in the Excel). */
  readonly approvalRate: Rate;
}

/** The table "Status by group": every group of the Lists sheet, empty ones too, then groups not in it. */
export interface StatusByGroupRow extends StatusTableRow {
  readonly group: string;
  readonly groupCode: string | null;
}

/** The table "Status by category": every category of the Lists sheet, empty ones too, then categories not in it. */
export interface StatusByCategoryRow extends StatusTableRow {
  readonly category: string;
}

/** Everything the dashboards show (summary rule: % first, count second). */
/** Overdue rows of one age (`OVERDUE_AGES`). */
export interface OverdueAgeCount extends OverdueAge {
  readonly count: number;
}

export interface KpiSummary {
  readonly reportDate: IsoDate;
  readonly tiles: KpiTiles;
  /** Absent in months frozen before 17 Dec 2026. */
  readonly overdueAges?: readonly OverdueAgeCount[] | undefined;
  readonly bases: RateBases;
  /** = tiles.approved.rate; the template's own percentage. */
  readonly approvalRate: Rate;
  readonly rejection: RejectionVsTarget;
  /** Statuses with `inDistribution` (unified v1: every code), settings order, zero counts kept. */
  readonly statusDistribution: readonly StatusDistributionShare[];
  /** All 8 statuses of the latest rows (counts as in Excel). */
  readonly statusCounts: Readonly<Record<Status, number>>;
  /** Every non-retired row of the selection by L / S / X. */
  readonly revisionStates: Readonly<Record<RevisionState, number>>;
  readonly byDiscipline: readonly BreakdownBar[];
  readonly byGroup: readonly BreakdownBar[];
  readonly byCategory: readonly BreakdownBar[];
  readonly bySubcontractor: readonly BreakdownBar[];
  /** SD rows only (D4); blank = "(not set)". Empty for an MS-only selection. */
  readonly byLocation2: readonly BreakdownBar[];
  readonly statusByGroup: readonly StatusByGroupRow[];
  readonly statusByCategory: readonly StatusByCategoryRow[];
  /** Latest SD rows with status B and Clear Copy not "Y" (docs/05 §4 rule 9). */
  readonly clearCopyReminders: number;
}

/** Subcontractors tab (detailed: counts as in Excel, plus the approval rate). Latest rows only (D2). */
export interface SubcontractorKpis {
  /** `subcontractorKey` of the name (letters and digits, lower-case, ADR-0015); "(none)" for blank. */
  readonly key: string;
  /** Most frequent spelling (trimmed; ties: first seen); "(none)" for blank. */
  readonly name: string;
  readonly total: number;
  readonly approved: number;
  readonly underReview: number;
  readonly reviseOrRejected: number;
  readonly overdue: number;
  readonly approvalRate: Rate;
}

/** One month of monthly progress (all revisions, docs/05 §5). Counts per month; cumulative % over the window. */
export interface MonthlyProgressPoint {
  readonly month: IsoMonth;
  /** Rows with Date Submitted in the month. */
  readonly submitted: number;
  /** Rows with status A / B (approved bucket) and Date Returned in the month. */
  readonly approved: number;
  readonly cumulativeSubmitted: number;
  readonly cumulativeApproved: number;
  /** cumulativeApproved ÷ cumulativeSubmitted; null while nothing was submitted in the window. */
  readonly cumulativeApprovalRate: Rate;
}

/** The 12 calendar months ending in the report month, oldest first. */
export interface MonthlyProgress {
  readonly reportMonth: IsoMonth;
  readonly months: readonly MonthlyProgressPoint[];
}
