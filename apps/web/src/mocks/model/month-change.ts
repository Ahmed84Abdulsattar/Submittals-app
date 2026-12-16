import type { KpiTiles, LogType, MonthChange } from '@innovo/contracts';
import { monthChange, previousClosedMonth, type IsoMonth } from '@innovo/domain';
import type { StoredSnapshot } from '../stored';
import { findSnapshot } from './snapshots';

interface MonthOfLog {
  readonly logType: LogType;
  readonly month: IsoMonth;
  /** The live figures of a draft; null for a closed month and a running one. */
  readonly tiles: KpiTiles | null;
}

/** The month against the closed month before it, as the API does it. */
export function changeSincePreviousMonth(all: readonly StoredSnapshot[], { logType, month, tiles }: MonthOfLog): MonthChange | null {
  const closed = all.filter((s) => s.snapshot.logType === logType).map((s) => s.snapshot.month);
  const previousMonth = previousClosedMonth(closed, month);
  if (previousMonth === null) return null;
  const now = tiles ?? findSnapshot(all, logType, month)?.snapshot.kpis.tiles;
  const before = findSnapshot(all, logType, previousMonth)?.snapshot.kpis.tiles;
  return now && before ? { previousMonth, figures: monthChange(before, now) } : null;
}
