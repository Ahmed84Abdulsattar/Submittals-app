/**
 * Demo-only realism (the app and its seed are untouched): the mock seed gives several projects the same synthetic
 * rows, so their figures would be identical. Here each project gets its own Ref. prefix and a deterministic, seeded
 * variation of consultant codes, dates, row count and subcontractor mix. Overdue Days is written as the template's
 * Excel formula would (@innovo/domain calculatedOverdueDays). KPIs are still computed by @innovo/domain in the browser.
 */
import { addDays, calculatedOverdueDays, daysBetween, type ConsultantCode, type ProjectSettings, type SubmittalRowData } from '@innovo/domain';

interface Profile {
  /** Chance that a returned latest revision gets another consultant code. */
  readonly recode: number;
  readonly codes: readonly (readonly [ConsultantCode, number])[];
  /** Chance that an under-review latest revision has been returned meanwhile. */
  readonly returnUr: number;
  /** Chance that a not-submitted latest revision has been submitted (becomes under review). */
  readonly submitNs: number;
  /** Whole Refs (all revisions) left out of this project. */
  readonly dropRefs: number;
  /** Days every date moves (earlier = negative). */
  readonly shift: number;
  /** Shuffle the subcontractor names among the project's Refs. */
  readonly reshuffleSubs: boolean;
}

const PROFILES: Readonly<Record<string, Profile>> = {
  i128: { recode: 0.2, codes: [['A', 4], ['B', 5], ['C', 1.5], ['D', 0.5]], returnUr: 0.25, submitNs: 0.1, dropRefs: 0, shift: 0, reshuffleSubs: false },
  i125: { recode: 0.5, codes: [['A', 2], ['B', 3], ['C', 3], ['D', 1.2]], returnUr: 0.05, submitNs: 0.4, dropRefs: 4, shift: -16, reshuffleSubs: true },
  i121: { recode: 0.3, codes: [['A', 3], ['B', 5], ['C', 1], ['D', 0.3]], returnUr: 0.2, submitNs: 0.2, dropRefs: 2, shift: -6, reshuffleSubs: true },
  i150: { recode: 0.4, codes: [['A', 2], ['B', 4], ['C', 2], ['D', 0.5]], returnUr: 0.1, submitNs: 0.3, dropRefs: 1, shift: -9, reshuffleSubs: true },
};
const DEFAULT_PROFILE: Profile = { recode: 0.3, codes: [['A', 3], ['B', 4], ['C', 2], ['D', 0.5]], returnUr: 0.15, submitNs: 0.2, dropRefs: 0, shift: 0, reshuffleSubs: false };

function seeded(text: string): () => number {
  let a = [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rnd: () => number, weights: readonly (readonly [T, number])[]): T {
  const total = weights.reduce((n, [, w]) => n + w, 0);
  let x = rnd() * total;
  for (const [v, w] of weights) if ((x -= w) <= 0) return v;
  return weights[weights.length - 1]![0];
}

/** "SYN1-SD-STR-0001" / "iXXX-MS-GEN-0001" / "i128-AB-…" -> "I125-SD-STR-0001". */
export const refFor = (code: string, ref: string): string => ref.replace(/^[^-]+-/, `${code.toUpperCase()}-`);

const DATE_FIELDS = ['plannedSubmissionDate', 'dateSubmitted', 'dateReturned', 'dateReceivedFromSubcon', 'dateSentToSubcon'] as const;

const minDate = (a: string, b: string): string => (a < b ? a : b);

export interface VariedRow {
  readonly id: string;
  data: SubmittalRowData;
  readonly corrected: boolean;
}

/** Varies one project's rows in place (new data objects); returns the ids of the Refs left out. */
export function varyProject<R extends VariedRow>(code: string, rows: R[], settings: ProjectSettings, today: string): R[] {
  const p = PROFILES[code] ?? DEFAULT_PROFILE;
  const rnd = seeded(`demo-${code}`);
  const groups = new Map<string, R[]>();
  for (const r of rows) {
    const key = `${r.data.logType}|${r.data.submittalRef.toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  // Leave out a few whole Refs (never a corrected one).
  const droppable = [...groups.entries()].filter(([, g]) => !g.some((r) => r.corrected));
  const dropped = new Set<string>();
  while (dropped.size < Math.min(p.dropRefs, droppable.length - 1)) dropped.add(droppable[Math.floor(rnd() * droppable.length)]![0]);
  // Subcontractor mix: a seeded permutation of the names used in each log of this project.
  const subMap = new Map<string, string | null>();
  if (p.reshuffleSubs) {
    for (const log of ['SD', 'MS', 'AB']) {
      const names = [...new Set(rows.filter((r) => r.data.logType === log).map((r) => r.data.subcontractor))];
      const shuffled = [...names].sort(() => rnd() - 0.5);
      names.forEach((n, i) => subMap.set(`${log}|${n}`, shuffled[i] ?? n));
    }
  }
  const kept: R[] = [];
  for (const [key, group] of groups) {
    if (dropped.has(key)) continue;
    const latestRev = Math.max(...group.map((r) => r.data.rev));
    const sub = group[0] ? (subMap.get(`${group[0].data.logType}|${group[0].data.subcontractor}`) ?? group[0].data.subcontractor) : null;
    for (const r of group) {
      if (r.corrected) {
        r.data = { ...r.data, submittalRef: refFor(code, r.data.submittalRef) };
        kept.push(r);
        continue;
      }
      const d: SubmittalRowData = { ...r.data, submittalRef: refFor(code, r.data.submittalRef), subcontractor: sub };
      const shifted = { ...d } as Record<string, unknown>;
      for (const f of DATE_FIELDS) {
        const v = d[f];
        if (typeof v === 'string' && p.shift !== 0) shifted[f] = minDate(addDays(v, p.shift), today);
      }
      let next = shifted as unknown as SubmittalRowData;
      if (r.data.rev === latestRev) next = varyLatest(next, p, rnd, settings, today);
      if (next.overdueSource === 'EXCEL') next = { ...next, overdueDays: calculatedOverdueDays(next, settings, today) };
      r.data = next;
      kept.push(r);
    }
  }
  return kept;
}

function varyLatest(d: SubmittalRowData, p: Profile, rnd: () => number, settings: ProjectSettings, today: string): SubmittalRowData {
  const period = d.rev === 0 ? settings.reviewDaysRev0 : settings.reviewDaysResubmission;
  if (d.consultantCode === 'TR' || d.consultantCode === 'E') return d;
  if (d.dateReturned !== null && d.consultantCode !== null) {
    return rnd() < p.recode ? { ...d, consultantCode: pick(rnd, p.codes) } : d;
  }
  if (d.dateSubmitted !== null && d.dateReturned === null) {
    if (rnd() >= p.returnUr) return d;
    const back = minDate(addDays(d.dateSubmitted, Math.max(3, period - 4 + Math.floor(rnd() * 8))), today);
    return daysBetween(d.dateSubmitted, back) < 1 ? d : { ...d, dateReturned: back, consultantCode: pick(rnd, p.codes) };
  }
  if (d.dateSubmitted === null && d.plannedSubmissionDate !== null && d.plannedSubmissionDate < today && rnd() < p.submitNs) {
    return { ...d, dateSubmitted: minDate(addDays(d.plannedSubmissionDate, Math.floor(rnd() * 10)), today) };
  }
  return d;
}
