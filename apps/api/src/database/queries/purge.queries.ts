import { Prisma } from '../generated/client';
import type { DbClient } from '../transaction-runner';

/**
 * The only way to delete append-only rows (ADR-0010 A1, ADR-0019 A1): SECURITY DEFINER functions that check the caller
 * is an admin (or the system). Call them inside the purge's TransactionRunner.run, before the rows they reference go.
 */
async function countOf(db: DbClient, query: Prisma.Sql): Promise<number> {
  const rows = await db.$queryRaw<{ n: number }[]>(query);
  return rows[0]?.n ?? 0;
}

/** D32 file purge: the corrections of the file's rows. */
export const purgeFileCorrections = (db: DbClient, fileId: string): Promise<number> =>
  countOf(db, Prisma.sql`SELECT app_purge_file_corrections(${fileId}::uuid) AS n`);

/** D34 project delete: the project's corrections. */
export const purgeProjectCorrections = (db: DbClient, projectId: string): Promise<number> =>
  countOf(db, Prisma.sql`SELECT app_purge_project_corrections(${projectId}::uuid) AS n`);

/** D34 project delete: every month-end snapshot version of the project with its rows. */
export const purgeProjectSnapshots = (db: DbClient, projectId: string): Promise<number> =>
  countOf(db, Prisma.sql`SELECT app_purge_project_snapshots(${projectId}::uuid) AS n`);
