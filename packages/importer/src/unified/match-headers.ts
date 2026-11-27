import { cellText } from '../cells';
import type { Cell } from '../sheet-reader';
import type { FieldSpec, MappingProfile, UnifiedField } from './profile';

/**
 * Header text comparison key (docs/data/import-mapping.md section 3): NFKC, NBSP/tabs/line breaks to a space,
 * dashes to "-", lower case, no ".", ":" or "*", collapsed spaces, no spaces around "-" and "/".
 */
export function normaliseHeader(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u00a0\t\r\n]+/g, ' ')
    .replace(/[–—−]/g, '-')
    .toLowerCase()
    .replace(/[.:*]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([-/])\s*/g, '$1')
    .trim();
}

export interface MatchedColumn {
  readonly field: UnifiedField;
  readonly column: number;
  readonly header: string;
  readonly viaAlias: boolean;
}

export interface CustomColumn {
  readonly column: number;
  /** Header text trimmed, original case. */
  readonly header: string;
  /** True when the header only repeated a field that another column already claimed. */
  readonly duplicateOf: UnifiedField | null;
  /** True when the header was a reserved object key (`__proto__`...) and got a suffix so it is a safe custom-field key. */
  readonly renamed: boolean;
}

const RESERVED_HEADERS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
const isReserved = (text: string): boolean => RESERVED_HEADERS.has(text.trim().toLowerCase());
const safeHeader = (text: string): string => (isReserved(text) ? `${text.trim()} (custom)` : text);

export interface HeaderMatch {
  readonly matched: readonly MatchedColumn[];
  readonly custom: readonly CustomColumn[];
  readonly missing: readonly FieldSpec[];
  /** Matched fields / profile fields, 0..1. */
  readonly ratio: number;
  readonly textCells: number;
}

function keyedFields(profile: MappingProfile): Map<string, { spec: FieldSpec; viaAlias: boolean }> {
  const keys = new Map<string, { spec: FieldSpec; viaAlias: boolean }>();
  for (const spec of profile.fields) {
    keys.set(normaliseHeader(spec.header), { spec, viaAlias: false });
    for (const alias of spec.aliases) {
      const key = normaliseHeader(alias);
      if (!keys.has(key)) keys.set(key, { spec, viaAlias: true });
    }
  }
  return keys;
}

/** Matches each non-blank header cell of the header row to a canonical field (first column left to right wins). */
export function matchHeaders(row: readonly Cell[], profile: MappingProfile): HeaderMatch {
  const keys = keyedFields(profile);
  const matched: MatchedColumn[] = [];
  const custom: CustomColumn[] = [];
  const taken = new Map<UnifiedField, number>();
  let textCells = 0;
  row.forEach((cell, column) => {
    const text = cellText(cell);
    if (text === null) return;
    textCells++;
    const hit = keys.get(normaliseHeader(text));
    if (hit && !taken.has(hit.spec.field)) {
      taken.set(hit.spec.field, column);
      matched.push({ field: hit.spec.field, column, header: text, viaAlias: hit.viaAlias && normaliseHeader(text) !== normaliseHeader(hit.spec.header) });
    } else {
      custom.push({ column, header: safeHeader(text), duplicateOf: hit ? hit.spec.field : null, renamed: isReserved(text) });
    }
  });
  const missing = profile.fields.filter((f) => !taken.has(f.field));
  return { matched, custom, missing, ratio: matched.length / profile.fields.length, textCells };
}
