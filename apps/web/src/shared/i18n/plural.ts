import { formatCount } from '@innovo/ui';

/**
 * A count with its noun: "1 row", "0 rows", "1,240 rows". The number has thousands separators (the app's one count
 * format); `many` defaults to `one` + "s" and is given for irregular forms ("1 correction conflicts" / "3 corrections
 * conflict").
 */
export function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}
