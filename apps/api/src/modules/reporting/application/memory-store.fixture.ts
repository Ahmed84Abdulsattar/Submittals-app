import type { LogType, Submittal } from '@innovo/contracts';
import { MonthAlreadyClosedError, type IsoMonth } from '@innovo/domain';
import type {
  RowWindow,
  SnapshotKey,
  SnapshotStore,
  SnapshotWrite,
  StoredSnapshot,
  StoredVersion,
} from './ports';

/** Test double of the append-only snapshot store (same rules as the Prisma adapter, in memory). */
export class MemoryStore implements SnapshotStore {
  readonly all: SnapshotWrite[] = [];

  saveAll(writes: readonly SnapshotWrite[]): Promise<void> {
    for (const { snapshot } of writes) {
      const clash = this.all.some(
        (w) =>
          w.snapshot.projectId === snapshot.projectId &&
          w.snapshot.logType === snapshot.logType &&
          w.snapshot.month === snapshot.month &&
          w.snapshot.version === snapshot.version,
      );
      if (clash) return Promise.reject(new MonthAlreadyClosedError(snapshot.month));
    }
    this.all.push(...writes);
    return Promise.resolve();
  }

  private pick(key: SnapshotKey): SnapshotWrite | null {
    const mine = this.all
      .filter(
        (w) =>
          w.snapshot.projectId === key.projectId &&
          w.snapshot.logType === key.logType &&
          w.snapshot.month === key.month &&
          (key.version === undefined || w.snapshot.version === key.version),
      )
      .sort((a, b) => b.snapshot.version - a.snapshot.version);
    return mine[0] ?? null;
  }

  find(key: SnapshotKey): Promise<StoredSnapshot | null> {
    return Promise.resolve(this.pick(key)?.snapshot ?? null);
  }

  versions(
    projectId: string,
    filter: { month?: IsoMonth; logType?: LogType },
  ): Promise<readonly StoredVersion[]> {
    const wanted = (s: StoredSnapshot): boolean =>
      s.projectId === projectId &&
      (filter.month === undefined || s.month === filter.month) &&
      (filter.logType === undefined || s.logType === filter.logType);
    return Promise.resolve(
      this.all
        .map((w) => w.snapshot)
        .filter(wanted)
        .sort(
          (a, b) =>
            a.month.localeCompare(b.month) || a.logType.localeCompare(b.logType) || a.version - b.version,
        ),
    );
  }

  newestOfMonth(projectIds: readonly string[], logType: LogType, month: IsoMonth): Promise<readonly StoredSnapshot[]> {
    const found = projectIds.map((projectId) => this.pick({ projectId, logType, month })?.snapshot ?? null);
    return Promise.resolve(found.filter((s): s is StoredSnapshot => s !== null));
  }

  versionsOfMonth(projectIds: readonly string[], month: IsoMonth): Promise<readonly StoredVersion[]> {
    return Promise.resolve(this.all.map((w) => w.snapshot).filter((s) => s.month === month && projectIds.includes(s.projectId)));
  }

  rows(
    key: SnapshotKey,
    window: RowWindow,
  ): Promise<{ readonly items: readonly Submittal[]; readonly total: number } | null> {
    const found = this.pick(key);
    if (found === null) return Promise.resolve(null);
    return Promise.resolve({
      items: found.rows.slice(window.skip, window.skip + window.take),
      total: found.rows.length,
    });
  }
}
