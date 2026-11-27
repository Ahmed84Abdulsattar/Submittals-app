import type { MonthEndSnapshot, SnapshotVersion } from '@innovo/contracts';
import type { DisciplineDefinition } from '@innovo/domain';
import { withCurrentDisciplineLabels } from '../domain/snapshot-disciplines';
import type { StoredSnapshot, StoredVersion, UserDirectory } from './ports';

/** Shown when the closer's account no longer exists: the audit trail keeps the id. */
const UNKNOWN_USER = 'Unknown user';

const nameOf = (names: ReadonlyMap<string, string>, id: string) => ({
  id,
  name: names.get(id) ?? UNKNOWN_USER,
});

/**
 * Stored figures + the closer's display name (looked up in `identity`). With the project's disciplines, the frozen
 * discipline bars are labelled with today's codes (display only, ADR-0017 A7); the figures stay as frozen.
 */
export async function presentSnapshots(
  users: UserDirectory,
  stored: readonly StoredSnapshot[],
  disciplines: readonly DisciplineDefinition[] = [],
): Promise<MonthEndSnapshot[]> {
  const names = await users.names([...new Set(stored.map((s) => s.closedById))]);
  return stored.map(({ closedById, kpis, ...rest }) => ({
    ...rest,
    kpis: withCurrentDisciplineLabels(kpis, disciplines),
    closedBy: nameOf(names, closedById),
  }));
}

export async function presentVersions(
  users: UserDirectory,
  stored: readonly StoredVersion[],
): Promise<SnapshotVersion[]> {
  const names = await users.names([...new Set(stored.map((v) => v.closedById))]);
  return stored.map(({ closedById, ...rest }) => ({ ...rest, closedBy: nameOf(names, closedById) }));
}
