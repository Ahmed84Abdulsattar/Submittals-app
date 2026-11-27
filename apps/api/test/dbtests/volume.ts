import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';

/**
 * Loads the volume data set of volume.sql (D63): `projects` x 3 logs x about `rowsPerLog` rows, then refreshes the KPI
 * views and ANALYZEs, as after a sync. Runs on a superuser connection (fixtures), in one session (pg_temp functions).
 */
export const VOLUME_SQL = resolve(import.meta.dirname, 'volume.sql');

export interface VolumeOptions {
  readonly projects: number;
  readonly rowsPerLog: number;
  /** Author of the corrections, comments, closes and audit entries (an existing user). */
  readonly authorId: string;
}

export async function loadVolume(superUrl: string, options: VolumeOptions): Promise<{ rows: number; seconds: number }> {
  const client = new pg.Client({ connectionString: superUrl });
  await client.connect();
  const started = performance.now();
  try {
    await client.query(readFileSync(VOLUME_SQL, 'utf8'));
    await client.query('BEGIN');
    const { rows } = await client.query<{ n: number }>('SELECT pg_temp.dbt_volume($1, $2, $3::uuid) AS n', [
      options.projects, options.rowsPerLog, options.authorId,
    ]);
    await client.query('COMMIT');
    await client.query('SELECT refresh_kpi_views()');
    await client.query('VACUUM ANALYZE');
    return { rows: rows[0]?.n ?? 0, seconds: Math.round((performance.now() - started) / 100) / 10 };
  } finally {
    await client.end();
  }
}

/** Size of the data set for the report: rows per table of interest and the on-disk size of submittal_rows. */
export async function volumeFacts(superUrl: string): Promise<Record<string, string | number>> {
  const client = new pg.Client({ connectionString: superUrl });
  await client.connect();
  try {
    const { rows } = await client.query<Record<string, string | number>>(`
      SELECT (SELECT count(*) FROM projects)::int AS projects,
             (SELECT count(*) FROM source_files WHERE status = 'ACTIVE')::int AS logs,
             (SELECT count(*) FROM submittal_rows)::int AS submittal_rows,
             (SELECT count(*) FROM submittal_rows WHERE revision_state = 'L')::int AS latest_rows,
             (SELECT count(*) FROM corrections)::int AS corrections,
             (SELECT count(*) FROM month_snapshot_rows)::int AS snapshot_rows,
             pg_size_pretty(pg_table_size('submittal_rows')) AS table_size,
             pg_size_pretty(pg_indexes_size('submittal_rows')) AS index_size,
             pg_size_pretty(pg_database_size(current_database())) AS database_size`);
    return rows[0] ?? {};
  } finally {
    await client.end();
  }
}
