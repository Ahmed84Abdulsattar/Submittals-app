import type { KpiDigest, LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import {
  TransactionRunner,
  deleteRegisterRows,
  kpiDigestsOf,
  onlyUuids,
  registerFilterValuesOf,
  registerHashesOf,
  registerIds,
  registerPage,
  registerRefRowIds,
  registerStampsOf,
  upsertRegisterLog,
  upsertRegisterRows,
  type RegisterFilterParams,
  type RegisterRowRecord,
  type RegisterStampRow,
} from '../../../database';
import type {
  HashedIndexRow,
  LogStampState,
  RegisterIndexReader,
  RegisterIndexStore,
  RegisterLogWrite,
  RegisterPageIds,
  RegisterScope,
  StoredKpiDigest,
} from '../application/register-index.port';
import type { FilterOptionValues } from '../domain/filter-options';
import type { RegisterQuery } from '../domain/register-query';

/** The index row as the shared query stores it (the same fields; the hash beside them). */
const recordOf = ({ row, contentHash }: HashedIndexRow): RegisterRowRecord => ({ ...row, contentHash });

function stampOf(r: RegisterStampRow): LogStampState {
  const { indexedVersion, settingsHash, businessDay, rulesRevision, hasKpiDigest } = r;
  const digestRevision = r.digestRevision ?? 0;
  const indexed =
    indexedVersion === null || settingsHash === null || businessDay === null || rulesRevision === null
      ? null
      : { logVersion: indexedVersion, settingsHash, businessDay, rulesRevision, digestRevision, hasKpiDigest };
  return { projectId: r.projectId, logType: r.logType, version: r.version, indexed };
}

/**
 * The query's parameters for the shared SQL, narrowed to the scope's log type. Null: a log-type filter that excludes the
 * scope's own type, so nothing matches (as the predicate over rows of that type only).
 */
function filterOf(scope: RegisterScope, query: RegisterQuery): RegisterFilterParams | null {
  const { sort, logTypes, ...filter } = query;
  void sort;
  if (logTypes.length > 0 && !logTypes.includes(scope.logType)) return null;
  return { ...filter, projectIds: onlyUuids(scope.projectIds), logTypes: [scope.logType] };
}

/** `register_rows` / `register_logs` (ADR-0029) through the shared queries of `src/database`; row-level security applies. */
@Injectable()
export class PgRegisterIndexStore implements RegisterIndexStore, RegisterIndexReader {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async stampsOf(projectIds: readonly string[] | null, logType: LogType | null): Promise<LogStampState[]> {
    const ids = projectIds === null ? null : onlyUuids(projectIds);
    return (await registerStampsOf(this.tx.current(), ids, logType)).map(stampOf);
  }

  async hashesOf(projectId: string, logType: LogType): Promise<ReadonlyMap<string, string>> {
    const rows = await registerHashesOf(this.tx.current(), projectId, logType);
    return new Map(rows.map((r) => [r.id, r.contentHash] as const));
  }

  upsertRows(rows: readonly HashedIndexRow[]): Promise<void> {
    return upsertRegisterRows(this.tx.current(), rows.map(recordOf));
  }

  deleteRows(ids: readonly string[]): Promise<void> {
    return deleteRegisterRows(this.tx.current(), ids);
  }

  async saveLog(log: RegisterLogWrite): Promise<void> {
    await upsertRegisterLog(this.tx.current(), log);
  }

  async filterValuesOf(projectIds: readonly string[], logType: LogType): Promise<ReadonlyMap<string, FilterOptionValues>> {
    const rows = await registerFilterValuesOf(this.tx.current(), onlyUuids(projectIds), logType);
    return new Map(rows.map((r) => [r.projectId, r.filterValues as FilterOptionValues] as const));
  }

  /** The digest comes back as the JSON `digestOf` gave (ADR-0030 proof 1: the results are the same after JSON). */
  async kpiDigestsOf(projectIds: readonly string[], logType: LogType): Promise<StoredKpiDigest[]> {
    const rows = await kpiDigestsOf(this.tx.current(), onlyUuids(projectIds), logType);
    return rows.map((r) => ({ projectId: r.projectId, digestRevision: r.digestRevision, digest: r.kpiDigest as KpiDigest }));
  }

  async page(scope: RegisterScope, query: RegisterQuery, window: { skip: number; take: number }): Promise<RegisterPageIds> {
    const filter = filterOf(scope, query);
    return filter === null ? { total: 0, ids: [] } : registerPage(this.tx.current(), filter, query.sort, window);
  }

  async allIds(scope: RegisterScope, query: RegisterQuery): Promise<string[]> {
    const filter = filterOf(scope, query);
    return filter === null ? [] : registerIds(this.tx.current(), filter, query.sort);
  }

  refRowIds(ids: readonly string[]): Promise<string[]> {
    return registerRefRowIds(this.tx.current(), onlyUuids(ids));
  }
}
