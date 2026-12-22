import type { LogType } from '../codes';
import type { ProjectRows } from './select';
import type { SubcontractorPerformance } from './subcontractor-performance';
import type { KpiTiles, MonthlyProgress, SubcontractorKpis } from './types';

/** The rows of one project with its id: the subcontractor pages compare projects side by side (D42). */
export interface IdentifiedProjectRows extends ProjectRows {
  readonly projectId: string;
}

/** One subcontractor of the portfolio list (D42): their KPIs over every selected project. */
export interface SubcontractorDirectoryEntry extends SubcontractorKpis {
  /** Every spelling seen, most frequent first; the first one is `name` unless names were merged (ADR-0015 A2). */
  readonly aliases: readonly string[];
  /** Projects with at least one of their latest rows. */
  readonly projectCount: number;
}

export interface SubcontractorProjectKpis {
  readonly projectId: string;
  readonly kpis: SubcontractorKpis;
  /** Summary tiles (% first) of their latest rows on that project. */
  readonly tiles: KpiTiles;
}

/** A subcontractor's page (D42): totals, per-project figures side by side and monthly progress. */
export interface SubcontractorProfile {
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly tiles: KpiTiles;
  readonly totals: SubcontractorKpis;
  /** First-time approval, rejection vs target, review rounds and their place among the others (docs/05 §15). */
  readonly performance: SubcontractorPerformance;
  /** Largest first. */
  readonly projects: readonly SubcontractorProjectKpis[];
  /** Every revision of theirs over all selected projects (docs/05 §5). */
  readonly monthlyProgress: MonthlyProgress;
  /** Same order as `projects`. */
  readonly progressByProject: readonly {
    readonly projectId: string;
    readonly monthlyProgress: MonthlyProgress;
  }[];
}

/** One log of a subcontractor: its own figures, never added to another log's (D40). */
export interface SubcontractorLog {
  readonly logType: LogType;
  /** Projects with at least one of their latest rows in this log. */
  readonly projectCount: number;
  /** All zero when they have nothing in this log. */
  readonly tiles: KpiTiles;
  /** Null when they have nothing in this log. */
  readonly performance: SubcontractorPerformance | null;
}

/** A log's figures with the spellings found in it (only the names of the logs are put together, to show one name). */
export interface SubcontractorLogPart extends SubcontractorLog {
  /** Their key, merged names resolved (ADR-0015 A2). */
  readonly key: string;
  /** The name chosen when names were merged, else null. */
  readonly mergedName: string | null;
  readonly spellings: readonly (readonly [name: string, rows: number])[];
}

export interface SubcontractorLogs {
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
  /** Shop Drawings, Materials, As Built: always the three of them, side by side. */
  readonly logs: readonly SubcontractorLog[];
}
