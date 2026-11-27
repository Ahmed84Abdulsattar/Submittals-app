import { resolveDiscipline, type DisciplineDefinition } from '@innovo/domain';

type Disciplines = readonly DisciplineDefinition[];

/**
 * Display of a frozen discipline code (ADR-0017 A7, ADR-0010): a month closed before D48 keeps its stored codes (STR,
 * CIV, FAC, ID, VT, "?"); on reading they are SHOWN as today's canonical code, resolved through the variants. The
 * stored snapshot is never rewritten, only what the reader shows. Without disciplines (no reference set) nothing changes.
 */
export function currentDisciplineCode(stored: string, disciplines: Disciplines): string {
  if (disciplines.length === 0 || stored.trim() === '') return stored;
  return resolveDiscipline(stored, disciplines).code;
}

/** The discipline bars of a frozen summary with their labels shown as current codes; keys and figures stay frozen. */
export function withCurrentDisciplineLabels<T extends { readonly byDiscipline: readonly { readonly label: string }[] }>(
  kpis: T,
  disciplines: Disciplines,
): T {
  return {
    ...kpis,
    byDiscipline: kpis.byDiscipline.map((bar) => ({ ...bar, label: currentDisciplineCode(bar.label, disciplines) })),
  };
}

/** A frozen register row with its discipline shown as the current code. */
export function withCurrentDiscipline<T extends { readonly discipline: string | null }>(row: T, disciplines: Disciplines): T {
  return row.discipline === null ? row : { ...row, discipline: currentDisciplineCode(row.discipline, disciplines) };
}
