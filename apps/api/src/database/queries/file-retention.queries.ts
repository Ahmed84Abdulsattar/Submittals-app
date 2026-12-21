import { Prisma } from '../generated/client';
import type { DbClient } from '../transaction-runner';

/** One replaced or refused file with the facts the retention rule of `importing` decides on (domain/file-retention.ts). */
export interface FileRetentionRow {
  readonly id: string;
  readonly projectId: string | null;
  readonly logType: string;
  readonly status: string;
  readonly source: string;
  readonly origin: string;
  readonly fileName: string;
  /** The source reference (`upload:<key>` or `sp:<item>`), not a StoragePort key. */
  readonly storageKey: string | null;
  readonly updatedAt: Date;
  readonly lastActivityAt: Date;
  readonly newest: boolean;
  readonly undoTarget: boolean;
  readonly undecided: boolean;
  readonly referencedByRows: boolean;
  readonly referencedByFiles: boolean;
  readonly holdsOnlyCopyOfDecision: boolean;
}

/** What still needs a file: each set is read once (MATERIALIZED, so PostgreSQL hashes it for the per-file checks). */
const NEEDED_SETS = Prisma.sql`
    WITH listed AS MATERIALIZED (
      SELECT f.id, f.project_id, f.log_type, f.sharepoint_item_id, f.created_at FROM source_files f
      WHERE EXISTS (SELECT 1 FROM sync_runs r WHERE r.file_id = f.id AND r.dry_run = false)
    ), newest AS MATERIALIZED (
      (SELECT DISTINCT ON (project_id, log_type) id FROM source_files WHERE project_id IS NOT NULL
        ORDER BY project_id, log_type, created_at DESC, id ASC)
      UNION (SELECT DISTINCT ON (project_id, log_type) id FROM listed WHERE project_id IS NOT NULL
        ORDER BY project_id, log_type, created_at DESC, id ASC)
      UNION (SELECT DISTINCT ON (sharepoint_item_id) id FROM source_files WHERE sharepoint_item_id IS NOT NULL
        ORDER BY sharepoint_item_id, created_at DESC, id ASC)
      UNION (SELECT DISTINCT ON (sharepoint_item_id) id FROM listed WHERE sharepoint_item_id IS NOT NULL
        ORDER BY sharepoint_item_id, created_at DESC, id ASC)
      UNION (SELECT DISTINCT ON (project_id, log_type, source, status) file_id FROM sync_runs
        WHERE dry_run = false AND project_id IS NOT NULL
        ORDER BY project_id, log_type, source, status, started_at DESC, id DESC)
    ), undo_targets AS MATERIALIZED (
      SELECT file_id FROM (
        SELECT file_id, row_number() OVER (PARTITION BY project_id, log_type, source ORDER BY last_applied DESC, file_id) AS n
        FROM (SELECT file_id, project_id, log_type, source, max(started_at) AS last_applied FROM sync_runs
              WHERE dry_run = false AND status IN ('SUCCEEDED', 'SUCCEEDED_WITH_WARNINGS') AND project_id IS NOT NULL
              GROUP BY file_id, project_id, log_type, source) applied
      ) ranked WHERE n <= 2
    ), row_runs AS MATERIALIZED (
      SELECT last_sync_run_id AS run_id FROM submittal_rows WHERE last_sync_run_id IS NOT NULL
      UNION SELECT removed_by_sync_run_id FROM submittal_rows WHERE removed_by_sync_run_id IS NOT NULL
      UNION SELECT retired_by_sync_run_id FROM submittal_rows WHERE retired_by_sync_run_id IS NOT NULL
    ), file_runs AS MATERIALIZED (
      SELECT g.last_sync_run_id AS run_id FROM source_files g JOIN sync_runs r ON r.id = g.last_sync_run_id WHERE r.file_id <> g.id
    ), replaced AS MATERIALIZED (
      SELECT replaces_file_id AS file_id FROM source_files WHERE replaces_file_id IS NOT NULL
    )`;

/** Per file: the facts of FileRetentionRow; the correlated checks use indexes on file_id / source_file_id / the decision key. */
const FACT_COLUMNS = Prisma.sql`
      f.id::text AS id, f.project_id::text AS "projectId", f.log_type::text AS "logType", f.status::text AS status,
      f.source::text AS source, f.origin::text AS origin, f.file_name AS "fileName", f.storage_key AS "storageKey",
      f.updated_at AS "updatedAt", GREATEST(f.updated_at, runs.last_run_at) AS "lastActivityAt",
      (f.id IN (SELECT id FROM newest)) AS newest,
      (f.id IN (SELECT file_id FROM undo_targets)) AS "undoTarget",
      (EXISTS (SELECT 1 FROM sync_runs r WHERE r.file_id = f.id AND r.status IN ('RUNNING', 'NEEDS_CONFIRMATION'))
        OR EXISTS (SELECT 1 FROM sync_runs r JOIN sync_holds h ON h.sync_run_id = r.id
                   WHERE r.file_id = f.id AND h.decision = 'PENDING')) AS undecided,
      (EXISTS (SELECT 1 FROM submittal_rows s WHERE s.source_file_id = f.id)
        OR EXISTS (SELECT 1 FROM sync_runs r WHERE r.file_id = f.id AND r.id IN (SELECT run_id FROM row_runs))) AS "referencedByRows",
      (f.id IN (SELECT file_id FROM replaced)
        OR EXISTS (SELECT 1 FROM sync_runs r WHERE r.file_id = f.id AND r.id IN (SELECT run_id FROM file_runs))) AS "referencedByFiles",
      EXISTS (
        SELECT 1 FROM review_rows d WHERE d.file_id = f.id AND d.decision <> 'PENDING' AND d.project_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM review_rows k JOIN source_files kf ON kf.id = k.file_id
            WHERE k.project_id = d.project_id AND k.log_type = d.log_type AND k.ref = d.ref AND k.rev IS NOT DISTINCT FROM d.rev
              AND k.payload_hash = d.payload_hash AND k.decision = d.decision AND kf.status IN ('ACTIVE', 'PENDING', 'MISSING'))
      ) AS "holdsOnlyCopyOfDecision"`;

/**
 * The SUPERSEDED / REJECTED files last changed before `before`, oldest first, with what still needs them (N2 / M5 file
 * history retention, run as SYSTEM). NEEDED_SETS are read once each (MATERIALIZED, hashed); the per-file checks use the
 * indexes on sync_runs(file_id), submittal_rows(source_file_id), review_rows(file_id) and review_rows' decision key.
 *  - newest: the newest file of each log and of each SharePoint item, over all files and over the listed ones (a real run;
 *    the catalog's "newest of" reads, which the Import hub's attention card relies on), and the file of the newest real run
 *    of each log + source per run status (the project list's sync state, prisma-project-figures.ts).
 *  - undo_targets: the files of the two newest applied runs of each log + source (PreviousFile: undo / delete go back there).
 *  - row_runs / file_runs: runs that submittal rows (last sync, removed by, retired by) or other files (last sync) name;
 *    plain uuid columns without a foreign key, so they are checked here.
 */
export function replacedFilesBefore(db: DbClient, before: Date): Promise<FileRetentionRow[]> {
  return db.$queryRaw<FileRetentionRow[]>(Prisma.sql`
    ${NEEDED_SETS}
    SELECT ${FACT_COLUMNS}
    FROM source_files f
    LEFT JOIN LATERAL (
      SELECT max(GREATEST(r.started_at, r.finished_at)) AS last_run_at FROM sync_runs r WHERE r.file_id = f.id
    ) runs ON true
    WHERE f.status IN ('SUPERSEDED', 'REJECTED') AND f.updated_at < ${before}
    ORDER BY f.updated_at ASC, f.id ASC`);
}
