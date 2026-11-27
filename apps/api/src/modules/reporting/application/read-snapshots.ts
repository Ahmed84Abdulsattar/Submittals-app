import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  type LogType,
  type MonthEndSnapshot,
  type SnapshotRowPage,
  type SnapshotVersionList,
} from '@innovo/contracts';
import { MonthNotClosedError, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { withCurrentDiscipline } from '../domain/snapshot-disciplines';
import {
  PROJECT_DIRECTORY,
  SNAPSHOT_STORE,
  USER_DIRECTORY,
  type ProjectDirectory,
  type SnapshotKey,
  type SnapshotStore,
  type StoredSnapshot,
  type UserDirectory,
} from './ports';
import { presentSnapshots, presentVersions } from './snapshot-view';

/** The stored snapshot, or MonthNotClosedError (404): a month that was never closed has no report. */
export async function requireSnapshot(store: SnapshotStore, key: SnapshotKey): Promise<StoredSnapshot> {
  const found = await store.find(key);
  if (found === null) throw new MonthNotClosedError(key.month, key.logType);
  return found;
}

/** The project's current disciplines, to show frozen codes as today's ones (none when the project is gone). */
async function disciplinesOf(projects: ProjectDirectory, projectId: string) {
  return (await projects.find(projectId))?.settings.disciplines ?? [];
}

/** GET /projects/{id}/snapshots/{month}: the newest (or the asked) version of a closed month, as frozen. */
@Injectable()
export class GetSnapshot {
  constructor(
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
  ) {}

  async execute(key: SnapshotKey): Promise<MonthEndSnapshot> {
    const found = await requireSnapshot(this.store, key);
    const disciplines = await disciplinesOf(this.projects, key.projectId);
    const [snapshot] = await presentSnapshots(this.users, [found], disciplines);
    if (snapshot === undefined) throw new MonthNotClosedError(key.month, key.logType);
    return snapshot;
  }
}

/** GET /projects/{id}/snapshots/{month}/versions: the audit trail of a closed month, oldest first. */
@Injectable()
export class ListSnapshotVersions {
  constructor(
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
  ) {}

  async execute(projectId: string, month: IsoMonth, logType: LogType): Promise<SnapshotVersionList> {
    const stored = await this.store.versions(projectId, { month, logType });
    return { items: await presentVersions(this.users, stored) };
  }
}

export interface SnapshotRowsInput {
  readonly key: SnapshotKey;
  readonly page?: number | undefined;
  readonly pageSize?: number | undefined;
}

/** GET /projects/{id}/snapshots/{month}/rows: the frozen latest rows of a closed month, paged like the register. */
@Injectable()
export class ListSnapshotRows {
  constructor(
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
  ) {}

  async execute(input: SnapshotRowsInput): Promise<SnapshotRowPage> {
    const page = Math.max(1, input.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, input.pageSize ?? DEFAULT_PAGE_SIZE));
    const found = await this.store.rows(input.key, { skip: (page - 1) * pageSize, take: pageSize });
    if (found === null) throw new MonthNotClosedError(input.key.month, input.key.logType);
    const disciplines = await disciplinesOf(this.projects, input.key.projectId);
    return {
      items: found.items.map((row) => withCurrentDiscipline(row, disciplines)),
      page,
      pageSize,
      total: found.total,
      totalPages: Math.ceil(found.total / pageSize),
    };
  }
}
