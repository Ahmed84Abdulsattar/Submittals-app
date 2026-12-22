import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * Finds the tables, views and SQL functions a piece of server code names (ADR-0032). Pure text scanning, so it runs
 * without a database. What it sees:
 * - Prisma delegates: `<client>.sourceFile.findMany(...)` → the model's table (`@@map` in schema.prisma);
 * - raw SQL: a known name after FROM, JOIN, INTO, UPDATE, TABLE or DELETE FROM (a write); SQL keywords are written in
 *   capitals in this code base; the name optionally quoted or prefixed with `public.`; and a known SQL function
 *   followed by `(`.
 * What it does not see: tables reached through a Prisma relation (`include`, `select` or a nested `where`; ADR-0032 lists
 * the known ones), and the tables a SQL function or view reads internally (covered by its owner).
 */

const PRISMA_METHODS = [
  'findMany', 'findFirst', 'findFirstOrThrow', 'findUnique', 'findUniqueOrThrow', 'create', 'createMany',
  'createManyAndReturn', 'update', 'updateMany', 'updateManyAndReturn', 'upsert', 'delete', 'deleteMany', 'count',
  'aggregate', 'groupBy',
].join('|');

const WRITE_METHODS = new Set(['create', 'createMany', 'createManyAndReturn', 'update', 'updateMany', 'updateManyAndReturn', 'upsert', 'delete', 'deleteMany']);

export interface TableUse {
  readonly table: string;
  readonly access: 'read' | 'write';
}

/** Model delegate name (`sourceFile`) → table name (`source_files`), from schema.prisma. */
export function delegatesOf(schema: string): Map<string, string> {
  const delegates = new Map<string, string>();
  const model = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
  for (const match of schema.matchAll(model)) {
    const [, name = '', body = ''] = match;
    const mapped = /@@map\("([^"]+)"\)/.exec(body)?.[1] ?? name;
    delegates.set(name.charAt(0).toLowerCase() + name.slice(1), mapped);
  }
  return delegates;
}

/** Tables reached through Prisma delegates in one source text. */
export function prismaUses(source: string, delegates: ReadonlyMap<string, string>): TableUse[] {
  const names = [...delegates.keys()].join('|');
  const call = new RegExp(`\\.\\s*(${names})\\s*\\.\\s*(${PRISMA_METHODS})\\s*\\(`, 'g');
  return [...source.matchAll(call)].map((match) => ({
    table: delegates.get(match[1] ?? '') ?? '',
    access: WRITE_METHODS.has(match[2] ?? '') ? ('write' as const) : ('read' as const),
  }));
}

/** The names the scan looks for: tables and views (after a SQL keyword) and SQL functions (before a parenthesis). */
export interface KnownNames {
  readonly relations: ReadonlySet<string>;
  readonly routines: ReadonlySet<string>;
}

/** Known tables, views and SQL functions named in the raw SQL of one source text. */
export function sqlUses(source: string, known: KnownNames): TableUse[] {
  const uses: TableUse[] = [];
  // `DELETE FROM` is tried before the bare `FROM`, so a delete counts as a write, not a read.
  const relation = /\b(DELETE\s+FROM|FROM|JOIN|INTO|UPDATE|TABLE)\s+(?:"?public"?\.)?"?([a-z_][a-z0-9_]*)"?/g;
  for (const match of source.matchAll(relation)) {
    const [, keyword = '', name = ''] = match;
    if (!known.relations.has(name)) continue;
    uses.push({ table: name, access: keyword === 'FROM' || keyword === 'JOIN' ? 'read' : 'write' });
  }
  // A SQL function may write (refresh, purge): counted as a write.
  for (const match of source.matchAll(/\b([a-z][a-z0-9_]*)\s*\(/g)) {
    const name = match[1] ?? '';
    if (known.routines.has(name)) uses.push({ table: name, access: 'write' });
  }
  return uses;
}

/** Every `.ts` file under a folder, tests and test fixtures excluded. */
export function sourceFilesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFilesUnder(path));
    else if (/\.ts$/.test(entry.name) && !/\.(test|spec|fixture)\.ts$/.test(entry.name)) out.push(path);
  }
  return out;
}

/** One exported query function of `src/database/queries` and the names its SQL uses. */
export interface QueryFunction {
  readonly name: string;
  readonly uses: readonly TableUse[];
}

/**
 * Splits a query file at its top-level declarations. An exported function or constant gets the names of its own
 * part; the names of every part that is not exported (imports, SQL fragments, helpers) are given to EVERY export of
 * the file, so a shared helper is never missed.
 */
export function queryFunctionsOf(source: string, known: KnownNames): QueryFunction[] {
  const starts = [...source.matchAll(/^(?:export\s+)?(?:async\s+)?(?:function|const|interface|type|class)\s+\w+/gm)];
  const cuts = [0, ...starts.map((match) => match.index ?? 0), source.length];
  const own: QueryFunction[] = [];
  const shared: TableUse[] = [];
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const part = source.slice(cuts[i], cuts[i + 1]);
    const exported = /^export\s+(?:async\s+)?(?:function|const)\s+(\w+)/.exec(part)?.[1];
    if (exported === undefined) shared.push(...sqlUses(part, known));
    else own.push({ name: exported, uses: sqlUses(part, known) });
  }
  return own.map((fn) => ({ name: fn.name, uses: [...fn.uses, ...shared] }));
}

/** Every exported query function under `src/database/queries`. */
export function queryFunctionsIn(dir: string, known: KnownNames): QueryFunction[] {
  return sourceFilesUnder(dir).flatMap((file) => queryFunctionsOf(readFileSync(file, 'utf8'), known));
}

/** Tables one module file uses: its own delegates and raw SQL, plus the names of every query function it calls. */
export function fileUses(
  source: string,
  delegates: ReadonlyMap<string, string>,
  known: KnownNames,
  queries: readonly QueryFunction[],
): TableUse[] {
  const uses = [...prismaUses(source, delegates), ...sqlUses(source, known)];
  for (const query of queries) {
    if (new RegExp(`\\b${query.name}\\b`).test(source)) uses.push(...query.uses);
  }
  return uses;
}

/** Module folder name of a file under `src/modules` (`importing`, `integrations/sharepoint`). */
export function moduleOf(modulesDir: string, file: string): string {
  const parts = relative(modulesDir, file).split(sep);
  return parts[0] === 'integrations' ? `${parts[0]}/${parts[1] ?? ''}` : (parts[0] ?? '');
}
