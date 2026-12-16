import type { LogType } from '../codes';
import { locationKey } from '../evaluate/filter';
import type { EvaluatedRow } from '../evaluate/types';
import { hasLocations } from '../project';
import { byLocation1 } from './breakdowns';
import { selectRows, type KpiOptions, type ProjectRows } from './compute-kpis';
import { isCounted, tallyOf, tilesOf } from './tally';
import type { Rate } from './types';

/** Detailed figures of a package: counts as in Excel plus the approval rate. Latest (L) rows only. */
export interface PackageCounts {
  readonly total: number;
  readonly approved: number;
  readonly underReview: number;
  readonly reviseOrRejected: number;
  readonly overdue: number;
  readonly lateVsPlan: number;
  readonly approvalRate: Rate;
}

/** One package: a value of "Location 1 – Phase / Package / Cluster" in the project's log (ADR-0023). */
export interface PackageKpis extends PackageCounts {
  /** `locationKey` of the value (trimmed, case ignored); "(not set)" for the rows without a Location 1. */
  readonly key: string;
  /** The spelling of the project's Lists, else the first one seen; "(not set)" for blank. */
  readonly name: string;
}

export interface PackageBreakdown {
  /** False for a log whose template has no location columns (Material): there is nothing to split by. */
  readonly hasPackages: boolean;
  /** Lists order, then other values by name, the rows without a Location 1 last. Adds up to `totals`. */
  readonly packages: readonly PackageKpis[];
  /** The same figures over every latest row of the log: the project KPIs of that log. */
  readonly totals: PackageCounts;
}

/** The summary tiles of the dashboards, kept as counts (detailed tab rule): no second KPI calculation. */
function countsOf(rows: readonly EvaluatedRow[]): PackageCounts {
  const tiles = tilesOf(tallyOf(rows));
  return {
    total: tiles.total,
    approved: tiles.approved.count,
    underReview: tiles.underReview.count,
    reviseOrRejected: tiles.reviseOrRejected.count,
    overdue: tiles.overdue.count,
    lateVsPlan: tiles.lateVsPlan.count,
    approvalRate: tiles.approved.rate,
  };
}

function rowsByPackage(rows: readonly EvaluatedRow[]): Map<string, EvaluatedRow[]> {
  const groups = new Map<string, EvaluatedRow[]>();
  for (const e of rows) {
    const key = locationKey(e.row.location1);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [e]);
    else group.push(e);
  }
  return groups;
}

/**
 * KPIs per package of ONE log of one project (D40: logs are never added together). Rows without a Location 1 are a group
 * of their own and are never dropped, so the packages always add up to the project's KPIs of the log.
 */
export function computePackageKpis(
  project: ProjectRows,
  logType: LogType,
  options: KpiOptions,
): PackageBreakdown {
  const scoped: KpiOptions = { ...options, filter: { ...options.filter, logTypes: [logType] } };
  const counted = selectRows([project], scoped).filter(isCounted);
  const groups = rowsByPackage(counted);
  return {
    hasPackages: hasLocations(logType),
    packages: byLocation1(counted, project.settings).map((bar) => ({
      key: bar.key,
      name: bar.label,
      ...countsOf(groups.get(bar.key) ?? []),
    })),
    totals: countsOf(counted),
  };
}
