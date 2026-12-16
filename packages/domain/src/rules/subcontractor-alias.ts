import { NO_SUBCONTRACTOR } from '../codes';
import { DomainError } from '../errors';
import type { SubcontractorAlias } from '../project';
import { subcontractorKey } from './subcontractor-key';

/** Who a row's Subcontractor text stands for, after the names an admin merged by hand (ADR-0015 A2). */
export interface SubcontractorIdentity {
  /** The key every figure groups by: the key of the name, or of the subcontractor it was merged into. */
  readonly key: string;
  /** The name chosen when names were merged; null when nothing was: the most frequent spelling is shown then. */
  readonly mergedName: string | null;
  /** Every key that names this subcontractor: a filter or a link with any of them finds their rows. */
  readonly keys: readonly string[];
}

/** The key of a name or key, merged names resolved. */
export function resolveSubcontractorKey(
  nameOrKey: string | null,
  aliases: readonly SubcontractorAlias[] = [],
): string {
  const key = subcontractorKey(nameOrKey);
  return aliases.find((a) => a.fromKey === key)?.toKey ?? key;
}

/** Reads names into identities; answers are remembered, since a log repeats few names over many rows. */
export function subcontractorIdentities(
  aliases: readonly SubcontractorAlias[] = [],
): (name: string | null) => SubcontractorIdentity {
  const byKey = new Map<string, SubcontractorIdentity>();
  for (const { toKey, toName } of aliases) {
    if (byKey.has(toKey)) continue;
    const from = aliases.filter((a) => a.toKey === toKey).map((a) => a.fromKey);
    const merged = { key: toKey, mergedName: toName, keys: [toKey, ...from] };
    for (const key of merged.keys) byKey.set(key, merged);
  }
  const byName = new Map<string | null, SubcontractorIdentity>();
  return (name) => {
    const known = byName.get(name);
    if (known !== undefined) return known;
    const key = subcontractorKey(name);
    const identity = byKey.get(key) ?? { key, mergedName: null, keys: [key] };
    byKey.set(key, identity);
    byName.set(name, identity);
    return identity;
  };
}

/** The two names cannot be merged at all: they are already one subcontractor, or one of them is no name. */
export class SubcontractorMergeInvalidError extends DomainError {
  readonly code = 'SUBCONTRACTOR_MERGE_INVALID';

  constructor(message: string) {
    super(message);
    this.name = 'SubcontractorMergeInvalidError';
  }
}

/** An existing merge is in the way; it has to be undone first. */
export class SubcontractorMergeConflictError extends DomainError {
  readonly code = 'SUBCONTRACTOR_MERGE_CONFLICT';

  constructor(message: string) {
    super(message);
    this.name = 'SubcontractorMergeConflictError';
  }
}

/**
 * The alias that counts `fromName` as `toName`, or the typed refusal. A merge is always one step deep: a name that is
 * merged is never a target, and a name that others were merged into is never merged itself. So no chain and no cycle can
 * exist, and undoing one merge never changes what another one means.
 */
export function planSubcontractorMerge(
  aliases: readonly SubcontractorAlias[],
  fromName: string,
  toName: string,
): SubcontractorAlias {
  const [fromKey, toKey] = [subcontractorKey(fromName), subcontractorKey(toName)];
  const none = subcontractorKey(NO_SUBCONTRACTOR);
  if (fromKey === none || toKey === none) throw new SubcontractorMergeInvalidError('Choose two subcontractor names.');
  if (fromKey === toKey)
    throw new SubcontractorMergeInvalidError(`"${fromName}" and "${toName}" already count as one subcontractor.`);
  const merged = aliases.find((a) => a.fromKey === fromKey);
  if (merged !== undefined)
    throw new SubcontractorMergeConflictError(`"${fromName}" is already merged into "${merged.toName}". Undo that merge first.`);
  const target = aliases.find((a) => a.fromKey === toKey);
  if (target !== undefined)
    throw new SubcontractorMergeConflictError(`"${toName}" is merged into "${target.toName}". Choose "${target.toName}" instead.`);
  if (aliases.some((a) => a.toKey === fromKey))
    throw new SubcontractorMergeConflictError(
      `Other names are merged into "${fromName}". Undo those merges first, or merge "${toName}" into "${fromName}" instead.`,
    );
  return { fromKey, toKey, toName };
}
