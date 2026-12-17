import {
  applyCorrections,
  evaluateRows,
  isInEffect,
  rowsAsAt,
  type Correction,
  type EffectiveRow,
  type IsoDate,
  type ProjectSettings,
} from '@innovo/domain';
import type { ReadModel, RowView, StoredRow } from './row-model';

type Group = 'active' | 'retired' | 'removed';

function groupOf(row: StoredRow): Group {
  if (row.removedAt !== null) return 'removed';
  return row.data.retired ? 'retired' : 'active';
}

function evaluateGroup(
  rows: readonly StoredRow[],
  corrections: readonly Correction[],
  settings: ProjectSettings,
  today: IsoDate,
): RowView[] {
  const effective = rows.map((r) => applyCorrections(r.data, r.rowKey, corrections));
  return viewsOf(rows, effective, corrections, settings, today);
}

function viewsOf(
  rows: readonly StoredRow[],
  effective: readonly EffectiveRow[],
  corrections: readonly Correction[],
  settings: ProjectSettings,
  today: IsoDate,
): RowView[] {
  const evaluated = evaluateRows(
    effective.map((e) => e.row),
    settings,
    today,
  );
  return rows.flatMap((stored, i) => {
    const eff = effective[i];
    const ev = evaluated[i];
    if (eff === undefined || ev === undefined) return [];
    const inEffect = corrections.filter((c) => c.rowKey === stored.rowKey && isInEffect(c));
    return [{ stored, effective: eff, ev, inEffect }];
  });
}

/**
 * Every given row with effective values (corrections applied) and calculated columns. Active, retired legacy and
 * soft-removed rows are evaluated apart, so a retired or removed revision never makes a live row look superseded
 * (L/S/X compares revisions inside one group). Same order as `rows`. Pass whole Refs (every revision of a Ref.), not a
 * page, or the revision states are wrong.
 */
export function viewRows(
  rows: readonly StoredRow[],
  corrections: readonly Correction[],
  settings: ProjectSettings,
  today: IsoDate,
): RowView[] {
  const groups: Record<Group, StoredRow[]> = { active: [], retired: [], removed: [] };
  for (const row of rows) groups[groupOf(row)].push(row);
  const views = (Object.keys(groups) as Group[]).flatMap((g) =>
    evaluateGroup(groups[g], corrections, settings, today),
  );
  const order = new Map(rows.map((r, i) => [r.id, i]));
  return views.sort((a, b) => (order.get(a.stored.id) ?? 0) - (order.get(b.stored.id) ?? 0));
}

/** The active rows as the log stood at the end of `day` (`rowsAsAt`): what a closed month keeps. Whole Refs, as above. */
export function viewRowsAsAt(
  rows: readonly StoredRow[],
  corrections: readonly Correction[],
  settings: ProjectSettings,
  day: IsoDate,
): RowView[] {
  const active = rows.filter((row) => groupOf(row) === 'active');
  const effective = active.map((r) => applyCorrections(r.data, r.rowKey, corrections));
  const past = rowsAsAt(effective.map((e) => e.row), day);
  const present = active.flatMap((stored, i) => {
    const [eff, row] = [effective[i], past[i]];
    return eff === undefined || row === undefined || row === null ? [] : [{ stored, effective: { ...eff, row } }];
  });
  return viewsOf(present.map((p) => p.stored), present.map((p) => p.effective), corrections, settings, day);
}

/** The read-model columns of a row (ADR-0009) from its view. A row with no status stays null. */
export function readModelOf(view: RowView): ReadModel {
  const c = view.ev.classification;
  return {
    revisionState: view.ev.revisionState,
    status: view.ev.status,
    discipline: c.discipline,
    groupName: c.group,
  };
}

export function sameReadModel(a: ReadModel, b: ReadModel): boolean {
  return (
    a.revisionState === b.revisionState &&
    a.status === b.status &&
    a.discipline === b.discipline &&
    a.groupName === b.groupName
  );
}
