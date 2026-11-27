/** Value normalisation of the legacy logs (docs/data/legacy-import-mapping.md sections 3, 5, 7). */
import { resolveDiscipline, type DisciplineDefinition } from '@innovo/domain';

/**
 * Legacy-profile synonyms (ADR-0011, ADR-0017 A5): old-log values that are not variants of the reference disciplines ->
 * a canonical discipline code. Codes and variants (STR, AR, VT, FAC, OT...) come from the reference data, never from here.
 */
const LEGACY_SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  STU: ['structural', 'se', 'wp'],
  ARC: ['arch', 'architectural', 'fc'],
  CIVIL: ['ce', 'cv', 'ws', 'sw'],
  BMU: ['facade', 'façade'],
  INT: ['ffe', 'sig', 'swf'],
  VET: ['vh', 'conveying'],
  LAN: ['ir'],
  GEN: ['general', 'prw', 'logistics', 'mockup', 'all'],
};

/** MEP disciplines are out of scope (Q12) and excluded from the import. */
const MEP = new Set(['electrical', 'elv', 'plumbing', 'hvac', 'fire fighting', 'mep', 'mechanical services', 'sas', 'ele', 'ee', 'me']);

const SYNONYM_BY_VALUE = new Map(Object.entries(LEGACY_SYNONYMS).flatMap(([code, values]) => values.map((v) => [v, code] as const)));

/** Lower-case, trailing dots dropped, spaces collapsed: "Arch." -> "arch". */
function disciplineKey(raw: string): string {
  return raw.normalize('NFKC').trim().toLowerCase().replace(/\.+$/, '').replace(/\s+/g, ' ');
}

/** The full value first, then for `XX-...` forms only the part before the first "-". */
function candidates(raw: string): string[] {
  const key = disciplineKey(raw);
  const head = key.split('-')[0]?.trim() ?? key;
  return head === key ? [key] : [key, head];
}

/**
 * Canonical discipline code of a legacy Discipline value: the full value, then for `XX-...` forms the head, each first
 * against the legacy synonyms, then against the reference disciplines and their variants. Null when neither knows it
 * (XAD, "Arch/Structural", "xxxxxxx"...): the value is then kept as typed and counted as Others by the domain.
 */
export function normaliseDiscipline(raw: string | null, disciplines: readonly DisciplineDefinition[]): string | null {
  if (raw === null) return null;
  for (const key of candidates(raw)) {
    const code = SYNONYM_BY_VALUE.get(key);
    if (code !== undefined) return code;
    const resolved = resolveDiscipline(key, disciplines);
    if (resolved.match === 'EXACT') return resolved.code;
  }
  return null;
}

export function isMepDiscipline(raw: string | null): boolean {
  return raw !== null && candidates(raw).some((key) => MEP.has(key));
}

/** Values of the Latest / State column that mean the record was terminated or withdrawn (forces TR). */
const TERMINATED_STATES = new Set(['W', 'T', 'WITHDRAWN', 'TERMINATED', 'CANCELLED', 'CANCELED', 'NOT REQUIRED', 'NOT IN USE']);

export function isTerminatedState(raw: string | null): boolean {
  return raw !== null && TERMINATED_STATES.has(raw.trim().replace(/\s+/g, ' ').toUpperCase());
}

const pad = (n: string): string => n.padStart(2, '0');

/** One level written in an old log -> the standard code, or null when it is not a known form. */
function singleLevel(upper: string): string | null {
  const basement = /^(?:B0?|BASEMENT ?)([1-5])$/.exec(upper);
  if (basement) return `B0${basement[1]}`;
  if (upper === 'LGF') return 'LG';
  if (['GF', 'GFL', 'GLF', 'GROUND FLOOR', '-GF'].includes(upper)) return 'GF';
  if (upper === 'MEZZANINE') return 'MZ';
  if (/^PODIUM( \d+)?$/.test(upper)) return 'PD';
  if (upper.startsWith('PENTHOUSE')) return 'PH';
  if (['RF', 'RFL', 'LR', 'LRF', 'ROOF', 'LOWER ROOF'].includes(upper)) return 'RF';
  if (upper === 'URF' || upper === 'UPPER ROOF') return 'URF';
  if (upper === 'TYP' || upper === 'TYPICAL') return 'TYP';
  if (upper === 'ALL') return 'ALL';
  if (['GEN', 'GENERAL', 'NA', 'ZZZ'].includes(upper)) return 'GEN';
  const floor = /^(?:[LF]0?(\d{1,2})|(\d{1,2})(?:ST|ND|RD|TH) FLOOR|(\d{1,2}) FLR)$/.exec(upper);
  const number = floor?.[1] ?? floor?.[2] ?? floor?.[3];
  return number === undefined ? null : `L${pad(number)}`;
}

/**
 * Level text -> standard code (legacy-logs.md LEVEL CODES), only when it exactly matches a known form; ranges
 * ("L4 to 20" -> "L04-L20") when both ends convert; anything else is kept as typed.
 */
export function levelCode(raw: string): string {
  const text = raw.trim();
  const upper = text.toUpperCase().replace(/\s+/g, ' ');
  const single = singleLevel(upper);
  if (single !== null) return single;
  const range = /^(.+?) TO (.+)$/.exec(upper);
  if (range) {
    const from = singleLevel(range[1] ?? '');
    const to = singleLevel(range[2] ?? '') ?? (/^\d{1,2}$/.test(range[2] ?? '') ? `L${pad(range[2] ?? '')}` : null);
    if (from !== null && to !== null) return `${from}-${to}`;
  }
  return text;
}

/** "C001, C002 & C009" -> "C001" (the rest stays in the title). */
export function firstBlock(raw: string): string {
  return raw.split(/[,&]/)[0]?.trim() ?? raw;
}

/** "CA.00" -> "CA" (i121 AREA: mansion type before the dot). */
export function beforeDot(raw: string): string {
  return raw.split('.')[0]?.trim() ?? raw;
}
