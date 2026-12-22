import { createHash } from 'node:crypto';
import { KPI_DIGEST_REVISION, digestOfEvaluated, type KpiDigest, type LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { optionValuesOf } from '../domain/filter-options';
import { REGISTER_INDEX_REVISION, registerIndexOf } from '../domain/register-index';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/persistence';
import { LOG_LOCK, type LogLock } from './ports';
import { REGISTER_INDEX_STORE, type HashedIndexRow, type RegisterIndexStore } from './register-index.port';
import { RowViewLoader, type FreshLog } from './row-view-loader';
import { settingsHashOf } from './settings-hash';

/** The hash of an index row's values: a row is written again only when it changes. */
function hashed(view: FreshLog['views'][number]): HashedIndexRow {
  const row = registerIndexOf(view);
  return { row, contentHash: createHash('sha256').update(JSON.stringify(row)).digest('base64') };
}

/**
 * The KPI digest of a log (ADR-0030 section 3): its live rows (not removed, not retired) with corrections applied, in
 * row order, as `reporting` gives them to the KPI rules (`effectiveRowsOf` in reporting/application/kpi-summary.ts; change
 * both together; kpi-equivalence.int.test.ts proves they agree); no filter but the log type; for the business day of
 * the build.
 */
export function kpiDigestOfLog(logType: LogType, views: FreshLog['views']): KpiDigest {
  // `digestOfEvaluated` needs `evaluateRows` over exactly these rows. `viewRows` (domain/row-views.ts, `groupOf` +
  // `evaluateGroup`) evaluates the active group (not removed, not retired) on its own, corrections applied, with the
  // log's settings and business day: these `ev` are that evaluation. If it ever evaluates live rows together with
  // removed or retired ones, this digest is wrong (register-indexer.test.ts, kpi-equivalence.int.test.ts).
  const live = views.filter((v) => v.stored.removedAt === null && !v.stored.data.retired);
  return digestOfEvaluated(live.map((v) => v.ev), { logTypes: [logType] });
}

/**
 * Writes the register index of a log (ADR-0029 section 2): `registerIndexOf` of every row (live, retired, removed), only
 * the rows whose values changed, the ids that are gone removed, then the log's option values, KPI digest (ADR-0030) and
 * stamp. The stamp's version is read after every other write of the transaction, so a log written later is stale, never
 * wrongly fresh.
 */
@Injectable()
export class RegisterIndexer {
  constructor(
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
    @Inject(REGISTER_INDEX_STORE) private readonly store: RegisterIndexStore,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(LOG_LOCK) private readonly lock: LogLock,
  ) {}

  /**
   * Inside the caller's transaction, after its last write to the rows or corrections of the log, with the rows as that
   * transaction sees them (`log` of every log type, or of this one). The caller holds the log lock as it does for its writes.
   */
  async write(projectId: string, logType: LogType, log: FreshLog): Promise<void> {
    const views = log.views.filter((v) => v.stored.data.logType === logType);
    const rows = views.map(hashed);
    const stored = await this.store.hashesOf(projectId, logType);
    const kept = new Set(rows.map((r) => r.row.id));
    const gone = [...stored.keys()].filter((id) => !kept.has(id));
    if (gone.length > 0) await this.store.deleteRows(gone);
    const changed = rows.filter((r) => stored.get(r.row.id) !== r.contentHash);
    if (changed.length > 0) await this.store.upsertRows(changed);
    await this.store.saveLog({
      projectId,
      logType,
      settingsHash: settingsHashOf(log.project.settings),
      businessDay: log.today,
      rulesRevision: REGISTER_INDEX_REVISION,
      filterValues: optionValuesOf(views),
      rowCount: views.length,
      kpiDigest: kpiDigestOfLog(logType, views),
      digestRevision: KPI_DIGEST_REVISION,
    });
  }

  /** On its own (the job, the CLI): one transaction, the log lock, the rows read fresh. */
  rebuild(projectId: string, logType: LogType): Promise<void> {
    return this.unitOfWork.run(async () => {
      await this.lock.acquire(projectId, logType);
      await this.write(projectId, logType, await this.loader.freshLog(projectId, logType));
    });
  }
}
