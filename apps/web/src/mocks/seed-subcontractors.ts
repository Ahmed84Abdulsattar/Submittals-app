import type { LogType } from '@innovo/contracts';
import type { FixtureRow } from '@innovo/importer/fixtures';

/**
 * Subcontractor names of the demo data (D42): the synthetic Shop Drawing and As Built fixtures carry none, so the seed
 * names one per discipline of the ref. The same firms work on several projects, spelled differently per project
 * (case, dots, dashes), as real logs do: the subcontractor pages show them as one firm.
 */

/** Spelling of each firm per demo project variant (0 = first spelling, 1 = second). */
const FIRMS: Readonly<Record<string, readonly [string, string]>> = {
  STR: ['Al Nasr Contracting LLC', 'AL NASR CONTRACTING L.L.C.'],
  CIV: ['Al Nasr Contracting LLC', 'Al-Nasr Contracting LLC'],
  ARC: ['Gulf Interiors Co.', 'GULF INTERIORS CO'],
  ID: ['Gulf Interiors Co.', 'Gulf Interiors Co'],
  FAC: ['Facade Systems Middle East', 'Facade-Systems Middle East'],
  LAN: ['Green Oasis Landscaping', 'GREEN OASIS LANDSCAPING'],
};

const DISCIPLINE = /-(STR|CIV|ARC|ID|FAC|LAN|GEN)-\d/;

function firmOf(ref: unknown, variant: 0 | 1): string | null {
  const discipline = typeof ref === 'string' ? DISCIPLINE.exec(ref)?.[1] : undefined;
  return discipline === undefined ? null : (FIRMS[discipline]?.[variant] ?? null);
}

/**
 * Names the subcontractor of Shop Drawing and As Built rows by discipline (GEN rows stay blank: "(none)"); Material rows
 * keep the sample's names, upper-cased for the second variant.
 */
export function withDemoSubcontractors(
  rows: readonly FixtureRow[],
  logType: LogType,
  variant: 0 | 1,
): FixtureRow[] {
  return rows.map((row) => {
    const current = row.fields.subcontractor;
    const name =
      logType === 'MS'
        ? variant === 1 && typeof current === 'string'
          ? current.toUpperCase()
          : current
        : firmOf(row.fields.submittalRef, variant);
    return { ...row, fields: { ...row.fields, subcontractor: name ?? null } };
  });
}
