import { NO_SUBCONTRACTOR } from '../codes';

/** The key of a blank Subcontractor: never ranked, never a profile, never merged. */
export const NO_SUBCONTRACTOR_KEY = NO_SUBCONTRACTOR.toLowerCase();

/**
 * "M/s ABC", "M/S. ABC", "Messrs ABC", "Messers. ABC": the courtesy prefix, not part of the name. Only with the slash:
 * a bare "MS" or "M.S." can be part of a name ("MS Steel").
 */
const COURTESY_PREFIX = /^(?:m\s*\/\s*s\b\.?|messrs\b\.?|messers\b\.?)\s*/u;

/**
 * Legal forms at the END of a name (UAE / GCC usage): "ABC LLC", "ABC L.L.C.", "ABC Co.", "ABC & Co", "ABC FZE",
 * "ABC FZ-LLC", "ABC W.L.L.", "ABC Est." are one subcontractor. Words like "Trading" or "Contracting" stay: they can tell
 * two companies apart.
 */
const LEGAL_FORMS = new Set(['llc', 'co', 'company', 'est', 'establishment', 'fze', 'fzco', 'fz', 'fzllc', 'ltd', 'limited', 'wll', 'plc', 'inc', 'pjsc', 'psc', 'pvt', 'llp']);

/** Words of a name; runs of single letters join ("l l c" -> "llc", "w l l" -> "wll"), so dotted forms match. */
function wordsOf(text: string): string[] {
  const words: string[] = [];
  for (const w of text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    const last = words.length - 1;
    if (w.length === 1 && last >= 0 && /^\p{L}+$/u.test(words[last] ?? '') && (words[last]?.length ?? 0) <= 3 && words.length > 1) {
      words[last] += w;
    } else words.push(w);
  }
  return words;
}

/**
 * Identity of a subcontractor across rows and projects (D42, ADR-0015, amended Dec 2026): Unicode NFKC, lower-case, the
 * courtesy prefix ("M/s", "Messrs") and trailing legal forms (LLC, L.L.C., Co., FZE, W.L.L. …) dropped, then every
 * character that is not a letter or digit removed. "M/s Al-Futtaim Carillion L.L.C." and "AL FUTTAIM CARILLION" give the
 * same key. A name that is only a legal form keeps it. Blank, or "(none)" itself -> "(none)". Idempotent.
 */
export function subcontractorKey(value: string | null): string {
  if (value === null || value.trim().toLowerCase() === NO_SUBCONTRACTOR_KEY) {
    return NO_SUBCONTRACTOR_KEY;
  }
  const text = value.normalize('NFKC').toLowerCase().trim().replace(COURTESY_PREFIX, '');
  const words = wordsOf(text);
  while (words.length > 1 && LEGAL_FORMS.has(words[words.length - 1] ?? '')) words.pop();
  const key = words.join('');
  return key === '' ? NO_SUBCONTRACTOR_KEY : key;
}
