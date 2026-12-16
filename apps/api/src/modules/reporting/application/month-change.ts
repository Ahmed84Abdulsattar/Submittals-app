import type { KpiTiles, LogType, MonthChange } from '@innovo/contracts';
import { monthChange, previousClosedMonth, type IsoMonth } from '@innovo/domain';
import type { SnapshotStore } from './ports';

export interface MonthOfLog {
  readonly projectId: string;
  readonly logType: LogType;
  readonly month: IsoMonth;
  /** The live figures of a draft; null for a closed month (they are read from its snapshot) and a running one. */
  readonly tiles: KpiTiles | null;
}

/** The month against the closed month before it, both in their newest version; null when there is nothing to compare. */
export async function changeSincePreviousMonth(store: SnapshotStore, input: MonthOfLog): Promise<MonthChange | null> {
  const { projectId, logType, month } = input;
  const closed = await store.versions(projectId, { logType });
  const previousMonth = previousClosedMonth(closed.map((v) => v.month), month);
  if (previousMonth === null) return null;
  const now = input.tiles ?? (await store.find({ projectId, logType, month }))?.kpis.tiles;
  const before = (await store.find({ projectId, logType, month: previousMonth }))?.kpis.tiles;
  if (now === undefined || before === undefined) return null;
  return { previousMonth, figures: monthChange(before, now) };
}
