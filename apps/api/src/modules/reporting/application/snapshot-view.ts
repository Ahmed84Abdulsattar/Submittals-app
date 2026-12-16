import type { MonthEndSnapshot, SnapshotVersion } from '@innovo/contracts';
import type { DisciplineDefinition } from '@innovo/domain';
import { withCurrentDisciplineLabels } from '../domain/snapshot-disciplines';
import type { StoredSnapshot, StoredVersion, UserDirectory } from './ports';

/** Shown when the closer's account no longer exists: the audit trail keeps the id. */
const UNKNOWN_USER = 'Unknown user';

/** Null for the system (an automatic freeze has no person behind it). */
export const personOf = (names: ReadonlyMap<string, string>, id: string | null) =>
  id === null ? null : { id, name: names.get(id) ?? UNKNOWN_USER };

const closersOf = (stored: readonly { readonly closedById: string | null }[]): string[] => [
  ...new Set(stored.map((s) => s.closedById).filter((id): id is string => id !== null)),
];

/**
 * Stored figures + the closer's display name (looked up in `identity`). With the project's disciplines, the frozen
 * discipline bars are labelled with today's codes (display only, ADR-0017 A7); the figures stay as frozen.
 */
export async function presentSnapshots(
  users: UserDirectory,
  stored: readonly StoredSnapshot[],
  disciplines: readonly DisciplineDefinition[] = [],
): Promise<MonthEndSnapshot[]> {
  const names = await users.names(closersOf(stored));
  return stored.map(({ closedById, kpis, ...rest }) => ({
    ...rest,
    kpis: withCurrentDisciplineLabels(kpis, disciplines),
    closedBy: personOf(names, closedById),
  }));
}

export async function presentVersions(
  users: UserDirectory,
  stored: readonly StoredVersion[],
): Promise<SnapshotVersion[]> {
  const names = await users.names(closersOf(stored));
  return stored.map(({ closedById, ...rest }) => ({ ...rest, closedBy: personOf(names, closedById) }));
}
