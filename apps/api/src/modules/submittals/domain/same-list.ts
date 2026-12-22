/** The same values in the same order (stored discipline warnings against computed ones, a row's warnings against the file's). */
export const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);
