import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { staleEntries, strayPlatformUses, unlistedUses, type FoundUse, type OwnershipRules } from './ownership-check';
import { CROSS_MODULE_ACCESS, PLATFORM_WRITERS, TABLE_OWNERS } from './table-ownership';
import {
  delegatesOf,
  fileUses,
  moduleOf,
  prismaUses,
  queryFunctionsIn,
  queryFunctionsOf,
  sourceFilesUnder,
  sqlUses,
  type KnownNames,
} from './table-scan';

/** ADR-0032: one owner module per table; any other access is listed with its reason. */
const API = resolve(import.meta.dirname, '../..');
const MODULES = join(API, 'src/modules');
const QUERIES = join(API, 'src/database/queries');
const MIGRATIONS = join(API, 'prisma/migrations');

/** Views or functions created by the migrations (the tables come from schema.prisma). */
function createdByMigrations(kind: 'VIEW' | 'FUNCTION'): Set<string> {
  const created = new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:MATERIALIZED\\s+)?${kind}\\s+"?([a-z_0-9]+)"?`, 'gi');
  const names = new Set<string>();
  for (const folder of readdirSync(MIGRATIONS, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
    const sql = readFileSync(join(MIGRATIONS, folder.name, 'migration.sql'), 'utf8');
    for (const match of sql.matchAll(created)) names.add(match[1] ?? '');
  }
  return names;
}

const schema = readFileSync(join(API, 'prisma/schema.prisma'), 'utf8');
const delegates = delegatesOf(schema);
const tables = new Set(delegates.values());
const views = createdByMigrations('VIEW');
const functions = createdByMigrations('FUNCTION');
const named = Object.keys(TABLE_OWNERS);
const known: KnownNames = {
  relations: new Set(named.filter((name) => tables.has(name) || views.has(name))),
  routines: new Set(named.filter((name) => functions.has(name))),
};
const rules: OwnershipRules = { owners: TABLE_OWNERS, allowed: CROSS_MODULE_ACCESS };

/** Every source file of `src` outside the modules (the generated Prisma client excluded), with the tables it names. */
function usesOutsideModules(): { file: string; table: string }[] {
  const outside = sourceFilesUnder(join(API, 'src')).filter((file) => !/[\\/](modules|generated)[\\/]/.test(file));
  return outside.flatMap((file) => {
    const source = readFileSync(file, 'utf8');
    const path = relative(API, file).replaceAll('\\', '/');
    return [...prismaUses(source, delegates), ...sqlUses(source, known)].map((use) => ({ file: path, table: use.table }));
  });
}

const infrastructureFiles = (): string[] =>
  sourceFilesUnder(MODULES).filter((file) => /[\\/]infrastructure[\\/]/.test(file));

function usesInModules(): FoundUse[] {
  const queries = queryFunctionsIn(QUERIES, known);
  return infrastructureFiles().flatMap((file) => {
    const source = readFileSync(file, 'utf8');
    const where = { module: moduleOf(MODULES, file), file: relative(API, file).replaceAll('\\', '/') };
    return fileUses(source, delegates, known, queries).map((use) => ({ ...use, ...where }));
  });
}

describe('table ownership in the code base', () => {
  it('gives every table of schema.prisma an owner', () => {
    expect([...tables].filter((table) => !(table in TABLE_OWNERS))).toEqual([]);
  });

  it('lets only the port adapters and the seed CLI name a platform table outside the modules', () => {
    expect(strayPlatformUses(usesOutsideModules(), TABLE_OWNERS, PLATFORM_WRITERS)).toEqual([]);
  });

  it('names only tables, views and functions that exist', () => {
    const existing = new Set([...tables, ...views, ...functions]);
    expect(named.filter((name) => !existing.has(name))).toEqual([]);
  });

  it('finds no access to another module table outside CROSS_MODULE_ACCESS', () => {
    expect(unlistedUses(usesInModules(), rules)).toEqual([]);
  });

  it('keeps CROSS_MODULE_ACCESS free of stale entries', () => {
    expect(staleEntries(usesInModules(), rules)).toEqual([]);
  });
});

describe('the ownership check itself', () => {
  const owners = { source_files: 'importing', submittal_rows: 'submittals', v_kpi_latest: 'submittals' };
  const tiny: OwnershipRules = { owners: { ...owners, audit_log: 'platform' }, allowed: [] };
  const use = (module: string, table: string, access: 'read' | 'write' = 'read'): FoundUse =>
    ({ module, table, access, file: `src/modules/${module}/infrastructure/x.ts` });

  it('fails on a new read of another module table', () => {
    expect(unlistedUses([use('projects', 'source_files')], tiny)).toHaveLength(1);
    expect(unlistedUses([use('importing', 'source_files')], tiny)).toEqual([]);
  });

  it('refuses a module write to a platform table, and a platform table named outside its writers', () => {
    expect(unlistedUses([use('files', 'audit_log', 'write')], tiny)).toHaveLength(1);
    const writers = { audit_log: ['src/database/prisma-persistence.ts'] };
    const found = [{ file: 'src/database/prisma-persistence.ts', table: 'audit_log' }, { file: 'src/common/x.ts', table: 'audit_log' }];
    expect(strayPlatformUses(found, tiny.owners, writers)).toEqual(['src/common/x.ts: names audit_log; write it through its platform port']);
  });

  it('needs a write entry for a write, a read entry is not enough', () => {
    const allowed = [{ module: 'projects' as const, table: 'source_files', access: 'read' as const, reason: 'r' }];
    expect(unlistedUses([use('projects', 'source_files')], { ...tiny, allowed })).toEqual([]);
    expect(unlistedUses([use('projects', 'source_files', 'write')], { ...tiny, allowed })).toHaveLength(1);
  });

  it('reports entries that are unused, owned, or wider than the code needs', () => {
    const allowed = [
      { module: 'projects' as const, table: 'source_files', access: 'read' as const, reason: 'r' },
      { module: 'submittals' as const, table: 'submittal_rows', access: 'read' as const, reason: 'r' },
      { module: 'files' as const, table: 'submittal_rows', access: 'write' as const, reason: 'r' },
    ];
    expect(staleEntries([use('files', 'submittal_rows')], { ...tiny, allowed })).toHaveLength(3);
  });

  const maps = new Map([['sourceFile', 'source_files'], ['submittalRow', 'submittal_rows']]);
  const names: KnownNames = {
    relations: new Set(['source_files', 'submittal_rows', 'v_kpi_latest']),
    routines: new Set(['refresh_log_kpis']),
  };

  it('sees Prisma delegates, raw SQL relations and SQL functions', () => {
    expect(prismaUses('await db.sourceFile\n  .groupBy({ by: [] })', maps)).toEqual([{ table: 'source_files', access: 'read' }]);
    expect(prismaUses('tx.submittalRow.deleteMany({})', maps)).toEqual([{ table: 'submittal_rows', access: 'write' }]);
    expect(sqlUses('SELECT * FROM "public"."v_kpi_latest" JOIN source_files s ON true', names)).toHaveLength(2);
    expect(sqlUses('SELECT refresh_log_kpis($1)', names)).toEqual([{ table: 'refresh_log_kpis', access: 'write' }]);
    expect(sqlUses('DELETE FROM source_files WHERE true', names)).toEqual([{ table: 'source_files', access: 'write' }]);
    expect(sqlUses('// an index on submittal_rows(source_file_id); rows from the file', names)).toEqual([]);
  });

  it('gives a module the names of the query functions it calls, helpers of the file included', () => {
    const file = [
      "const PART = Prisma.sql`JOIN source_files f ON true`;",
      'export async function kpiCounts(db) { return db.$queryRaw`SELECT * FROM v_kpi_latest ${PART}`; }',
      'export async function refresh(db) { return db.$executeRaw`SELECT refresh_log_kpis(1)`; }',
    ].join('\n');
    const queries = queryFunctionsOf(file, names);
    const used = fileUses('await kpiCounts(db, ids)', maps, names, queries).map((use) => use.table);
    expect(used.sort()).toEqual(['source_files', 'v_kpi_latest']);
  });
});
