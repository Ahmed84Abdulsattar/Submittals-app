import { CONSULTANT_CODES, type ConsultantCode, type Status } from '../codes';

/**
 * Extra spellings of a consultant code, per mapping profile (data, CONTRIBUTING.md 4.7). Keys and prefixes are compared after
 * normalising (trim, collapse spaces, upper-case). Exact aliases are checked first, so a profile can re-map a standard
 * code (i125 material logs: D = Information -> E). A value can also map to UR (legacy "AWA") = no consultant code.
 */
export interface StatusAliasTable {
  readonly exact: Readonly<Record<string, ConsultantCode | 'UR'>>;
  /** Value starts with the prefix (legacy "Terminated as per …", "Not in use - C"). */
  readonly prefixes: readonly { readonly prefix: string; readonly code: ConsultantCode }[];
}

/** Unified profile: W = withdrawn = TR (Q7). Anything else outside the standard codes is unknown. */
export const UNIFIED_STATUS_ALIASES: StatusAliasTable = { exact: { W: 'TR' }, prefixes: [] };

/** Legacy profiles (docs/data/legacy-import-mapping.md §4; Q13 aliases confirmed 2026-10-20). */
export const LEGACY_STATUS_ALIASES: StatusAliasTable = {
  exact: {
    W: 'TR',
    AWA: 'UR',
    'REVISE & RESUBMIT': 'C',
    FYI: 'E',
    'FOR REFERENCE': 'E',
    REFERENCE: 'E',
    REVIEWED: 'B',
    CLOSED: 'TR',
  },
  prefixes: ['TERMINATED', 'CANCELLED', 'CANCELED', 'NOT IN USE', 'WITHDRAWN'].map((prefix) => ({
    prefix,
    code: 'TR' as const,
  })),
};

/**
 * Result of normalising a raw consultant code cell.
 * - `code`: the consultant code, or null (blank, typed UR / NS, or unrecognised: the status then falls back to UR / NS).
 * - `normalised`: the raw value was not already an exact standard code (counted as info in the import report).
 * - `warning`: 'UNKNOWN_STATUS' when the value is not recognised (ADR-0007 C1).
 */
export interface CodeNormalisation {
  readonly code: ConsultantCode | null;
  readonly normalised: boolean;
  readonly warning: 'UNKNOWN_STATUS' | null;
}

const NUMERIC: Readonly<Record<string, ConsultantCode>> = {
  '1': 'A',
  '2': 'B',
  '3': 'C',
  '4': 'E',
};
/** "1", "CODE 1", "CODE1", "CODE-1", "CODE: 1", "1.0". */
const NUMERIC_PATTERN = /^(?:CODE\s*[-:]?\s*)?([1-4])(?:\.0+)?$/;
const CALCULATED: readonly Status[] = ['UR', 'NS'];

function cleaned(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}

function lookup(
  value: string,
  aliases: StatusAliasTable,
): ConsultantCode | 'UR' | 'NS' | undefined {
  const alias = aliases.exact[value];
  if (alias !== undefined) return alias;
  if ((CONSULTANT_CODES as readonly string[]).includes(value)) return value as ConsultantCode;
  if ((CALCULATED as readonly string[]).includes(value)) return value as 'UR' | 'NS';
  const numeric = NUMERIC_PATTERN.exec(value)?.[1];
  if (numeric !== undefined) return NUMERIC[numeric];
  return aliases.prefixes.find((p) => value.startsWith(p.prefix))?.code;
}

/**
 * Normalises a Consultant Code cell (docs/05 §4 rule 2, import-mapping.md §7.1): trim, collapse spaces, upper-case;
 * A–E / TR as is; 1→A 2→B 3→C 4→E incl. "Code n"; then the profile's aliases. A typed UR / NS is accepted as "no code"
 * (the status is calculated from the dates anyway).
 */
export function normaliseConsultantCode(
  raw: string | number | null,
  aliases: StatusAliasTable = UNIFIED_STATUS_ALIASES,
): CodeNormalisation {
  const text = raw === null ? '' : String(raw);
  const value = cleaned(text);
  if (value === '') return { code: null, normalised: false, warning: null };
  const found = lookup(value, aliases);
  if (found === undefined) return { code: null, normalised: false, warning: 'UNKNOWN_STATUS' };
  const exact = text === value && (CONSULTANT_CODES as readonly string[]).includes(value);
  const code = found === 'UR' || found === 'NS' ? null : found;
  return {
    code,
    normalised: !exact && !(CALCULATED as readonly string[]).includes(text),
    warning: null,
  };
}
