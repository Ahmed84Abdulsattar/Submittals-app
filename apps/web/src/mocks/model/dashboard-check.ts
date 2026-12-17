import type { DashboardCheck } from '@innovo/contracts';
import { compareWithDashboard } from '@innovo/domain';
import type { StoredFile } from '../stored';

/** The Dashboard sheet of a file against the app's figures for it (ADR-0027); null when there is nothing to compare. */
export function dashboardCheckOf(file: StoredFile | null): DashboardCheck | null {
  const kept = file?.dashboardFigures ?? null;
  if (kept === null) return null;
  const { result, figures } = compareWithDashboard(kept);
  return { result, figures: figures.map((f) => ({ ...f })) };
}
