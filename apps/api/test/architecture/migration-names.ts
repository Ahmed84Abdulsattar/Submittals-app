/**
 * Migration folder names (docs/data/database.md §6, CONTRIBUTING.md §5). Prisma applies the folders in name order, and
 * the name starts with a UTC time stamp `YYYYMMDDHHMMSS`. Until 21 Dec 2026 the folders were numbered by hand, some of
 * them days ahead of the calendar (the last one is 25 Dec 2026). A folder that `prisma migrate dev` names from the
 * clock before that day would sort BEFORE folders that are already applied, so a new database would be built in a
 * different order than the existing ones. The rules:
 * - every name is `<14-digit UTC stamp>_<snake_case>` and no two stamps are equal;
 * - the folders dated before the rule date stay exactly as they are (their number is frozen);
 * - a new folder sorts after every hand-numbered one, and is not dated more than one day ahead of
 *   whichever is later: now, or the folder before it (so the hand-numbered sequence continues from 25 Dec 2026
 *   one step at a time until the calendar catches up, and nobody jumps further ahead).
 */

/** The rule applies to every folder dated from this stamp on. */
export const RULE_FROM = '20261221000000';

/** Folders that existed before the rule and were dated before RULE_FROM. */
export const FOLDERS_BEFORE_RULE = 28;

/** Folders that existed before the rule and are dated on or after RULE_FROM (hand-numbered, some ahead of the calendar). */
export const HAND_NUMBERED = [
  '20261221100000_remove_ideas_board',
  '20261222100000_excel_age_and_missing_files',
  '20261222110000_dashboard_figures',
  '20261223100000_log_versions_and_kpis_per_log',
  '20261224100000_sync_runs_newest_run_index',
  '20261225100000_register_index',
] as const;

const NAME = /^(\d{14})_[a-z0-9]+(?:_[a-z0-9]+)*$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** `20261225100000` → milliseconds since the epoch (UTC). */
export function stampTime(stamp: string): number {
  const [y, mo, d, h, mi, s] = [0, 4, 6, 8, 10, 12].map((at, i) => Number(stamp.slice(at, at + (i === 0 ? 4 : 2))));
  return Date.UTC(y ?? 0, (mo ?? 1) - 1, d ?? 1, h ?? 0, mi ?? 0, s ?? 0);
}

function nameProblems(folders: readonly string[]): string[] {
  const problems = folders.filter((name) => !NAME.test(name)).map((name) => `${name}: not <YYYYMMDDHHMMSS>_<snake_case>`);
  const stamps = folders.map((name) => name.slice(0, 14));
  const twice = stamps.filter((stamp, i) => stamps.indexOf(stamp) !== i);
  return [...problems, ...[...new Set(twice)].map((stamp) => `${stamp}: used by two folders`)];
}

function newFolderProblems(folders: readonly string[], now: number): string[] {
  const problems: string[] = [];
  const known = new Set<string>(HAND_NUMBERED);
  const newestKnown = HAND_NUMBERED[HAND_NUMBERED.length - 1] ?? '';
  folders.forEach((name, i) => {
    if (name < RULE_FROM || known.has(name)) return;
    const previous = folders[i - 1] ?? name;
    const limit = Math.max(now, stampTime(previous.slice(0, 14))) + DAY_MS;
    if (name < newestKnown) problems.push(`${name}: sorts before ${newestKnown}; number it after the newest folder`);
    else if (stampTime(name.slice(0, 14)) > limit) problems.push(`${name}: dated more than a day ahead of today and of the folder before it`);
  });
  return problems;
}

/** Every rule a list of migration folder names breaks; `now` in milliseconds (UTC). */
export function migrationNameProblems(folderNames: readonly string[], now: number): string[] {
  const folders = [...folderNames].sort();
  const before = folders.filter((name) => name < RULE_FROM).length;
  const missing = HAND_NUMBERED.filter((name) => !folders.includes(name));
  return [
    ...nameProblems(folders),
    ...(before === FOLDERS_BEFORE_RULE ? [] : [`${before} folders dated before ${RULE_FROM}, expected ${FOLDERS_BEFORE_RULE}: a new folder is dated in the past`]),
    ...missing.map((name) => `${name}: an applied migration folder is missing or renamed`),
    ...newFolderProblems(folders, now),
  ];
}
