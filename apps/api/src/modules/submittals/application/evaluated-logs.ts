import { LOG_TYPES, type Correction, type IsoDate, type LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { evaluateLog, type EvaluatedLog } from '../domain/evaluated-log';
import type { StoredRow } from '../domain/row-model';
import { LogCache } from './log-cache';
import {
  CORRECTION_REPOSITORY,
  LOG_VERSION_READER,
  ROW_REPOSITORY,
  type CorrectionRepository,
  type LogVersionReader,
  type LogVersions,
  type ProjectContext,
  type RowRepository,
} from './ports';
import { settingsHashOf } from './settings-hash';

/** Projects read at once when their logs are not in the cache: keeps the memory of a first portfolio page bounded. */
const PROJECTS_PER_READ = 10;

interface Wanted {
  readonly project: ProjectContext;
  readonly logType: LogType;
  readonly key: string;
  /** Null: the log has no version the caller may see, so it is read and not kept. */
  readonly stamp: string | null;
}

type Evaluated = readonly [Wanted, EvaluatedLog];

/**
 * The evaluated logs of projects, from the cache when nothing changed (ADR-0020). What a log evaluates to depends on its
 * rows and corrections (the version, which the database changes with every write), the project's settings and the
 * business day, and the stamp names them all. The versions are read BEFORE the rows: a write in between costs one more
 * evaluation, never an old answer under a new version.
 */
@Injectable()
export class EvaluatedLogs {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository,
    @Inject(LOG_VERSION_READER) private readonly versions: LogVersionReader,
    @Inject(LogCache) private readonly cache: LogCache,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Read this first, before anything the logs are built from. Row-level security hides the logs of other projects. */
  versionsOf(projectIds: readonly string[]): Promise<LogVersions> {
    return this.versions.versionsOf(projectIds);
  }

  /** The logs of each project (by id), all log types or the one asked for. */
  async of(
    projects: readonly ProjectContext[],
    versions: LogVersions,
    logType?: LogType,
  ): Promise<ReadonlyMap<string, readonly EvaluatedLog[]>> {
    const now = this.clock.now().getTime();
    const today = this.clock.today();
    const wanted = projects.flatMap((p) => wantedOf(p, versions, today, logType));
    const found = new Map<string, EvaluatedLog>();
    for (const { key, stamp } of wanted) {
      const log = stamp === null ? null : this.cache.get(key, stamp, now);
      if (log !== null) found.set(key, log);
    }
    for (const [{ key, stamp }, log] of await this.evaluate(wanted.filter((w) => !found.has(w.key)), today)) {
      found.set(key, log);
      if (stamp !== null) this.cache.put(key, stamp, log, now);
    }
    this.cache.noteRequest([...found.values()], now);
    const logs = new Map<string, EvaluatedLog[]>(projects.map((p) => [p.id, []]));
    for (const { key, project } of wanted) {
      const log = found.get(key);
      if (log !== undefined) logs.get(project.id)?.push(log);
    }
    return logs;
  }

  /**
   * The same, always from the database and never kept: for a sync, which reads rows it has not committed. `today`: the
   * business day to evaluate for (the caller read it, so it can name it); the clock's by default.
   */
  async fresh(project: ProjectContext, logType?: LogType, today: IsoDate = this.clock.today()): Promise<readonly EvaluatedLog[]> {
    return (await this.evaluate(wantedOf(project, new Map(), today, logType), today)).map(([, log]) => log);
  }

  private async evaluate(wanted: readonly Wanted[], today: string): Promise<Evaluated[]> {
    const ids = [...new Set(wanted.map((w) => w.project.id))];
    const logs: Evaluated[] = [];
    for (let at = 0; at < ids.length; at += PROJECTS_PER_READ) {
      const batch = new Set(ids.slice(at, at + PROJECTS_PER_READ));
      const own = wanted.filter((w) => batch.has(w.project.id));
      const { rows, corrections } = await this.read(own, [...batch]);
      for (const w of own) {
        const { logType, project } = w;
        const input = { logType, rows: rows.get(w.key) ?? [], corrections: corrections.get(project.id) ?? [] };
        logs.push([w, evaluateLog({ ...input, settings: project.settings, today })]);
      }
    }
    return logs;
  }

  /** One read of rows per log type and one of corrections, for all the projects together (P1). */
  private async read(wanted: readonly Wanted[], projectIds: readonly string[]) {
    const types = LOG_TYPES.filter((type) => wanted.some((w) => w.logType === type));
    const idsOf = (type: LogType): string[] => wanted.filter((w) => w.logType === type).map((w) => w.project.id);
    const [corrections, ...loaded] = await Promise.all([
      this.corrections.allOfProjects(projectIds) as Promise<ReadonlyMap<string, Correction[]>>,
      ...types.map((type) => this.rows.loadProjectsRows(idsOf(type), { retired: true, removed: true, logType: type })),
    ]);
    const rows = new Map<string, StoredRow[]>(wanted.map((w) => [w.key, []]));
    for (const row of loaded.flat()) rows.get(`${row.projectId}:${row.data.logType}`)?.push(row);
    return { rows, corrections };
  }
}

function wantedOf(project: ProjectContext, versions: LogVersions, today: string, logType?: LogType): Wanted[] {
  const settings = settingsHashOf(project.settings);
  return (logType === undefined ? LOG_TYPES : [logType]).map((type) => {
    const key = `${project.id}:${type}`;
    const version = versions.get(key);
    return { project, logType: type, key, stamp: version === undefined ? null : `${version}|${today}|${settings}` };
  });
}
