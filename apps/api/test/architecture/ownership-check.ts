import type { CrossModuleAccess } from './table-ownership';
import type { TableUse } from './table-scan';

/** One use of a table found in one file of one module. */
export interface FoundUse extends TableUse {
  readonly module: string;
  readonly file: string;
}

export interface OwnershipRules {
  readonly owners: Readonly<Record<string, string>>;
  readonly allowed: readonly CrossModuleAccess[];
}

const allows = (entry: CrossModuleAccess, use: FoundUse): boolean =>
  entry.module === use.module && entry.table === use.table && (entry.access === 'write' || use.access === 'read');

/** Uses of another module's table that no allow-list entry covers (ADR-0032). */
export function unlistedUses(uses: readonly FoundUse[], rules: OwnershipRules): string[] {
  const problems = new Set<string>();
  for (const use of uses) {
    const owner = rules.owners[use.table];
    if (owner === undefined) problems.add(`${use.file}: ${use.table} has no owner in TABLE_OWNERS`);
    else if (owner !== use.module && !rules.allowed.some((entry) => allows(entry, use)))
      problems.add(`${use.file}: ${use.module} ${use.access}s ${use.table}, owned by ${owner}, and CROSS_MODULE_ACCESS has no entry for it`);
  }
  return [...problems].sort();
}

/** Allow-list entries that no longer match the code, or that name an owned or unknown table. */
export function staleEntries(uses: readonly FoundUse[], rules: OwnershipRules): string[] {
  const problems: string[] = [];
  for (const entry of rules.allowed) {
    const label = `${entry.module} → ${entry.table} (${entry.access})`;
    const owner = rules.owners[entry.table];
    const found = uses.filter((use) => use.module === entry.module && use.table === entry.table);
    if (owner === undefined) problems.push(`${label}: the table has no owner`);
    else if (owner === entry.module) problems.push(`${label}: the module owns this table; remove the entry`);
    else if (found.length === 0) problems.push(`${label}: no longer used; remove the entry`);
    else if (entry.access === 'write' && found.every((use) => use.access === 'read'))
      problems.push(`${label}: only read now; change the entry to 'read'`);
  }
  return problems;
}

/** A use of a table found in a file outside `src/modules`. */
export interface FileUse {
  readonly file: string;
  readonly table: string;
}

/** Uses of a `platform` table by a file that is not one of its listed writers (the port's adapter, the seed CLI). */
export function strayPlatformUses(
  uses: readonly FileUse[],
  owners: Readonly<Record<string, string>>,
  writers: Readonly<Record<string, readonly string[]>>,
): string[] {
  const stray = uses.filter((use) => owners[use.table] === 'platform' && !(writers[use.table] ?? []).includes(use.file));
  return [...new Set(stray.map((use) => `${use.file}: names ${use.table}; write it through its platform port`))].sort();
}
