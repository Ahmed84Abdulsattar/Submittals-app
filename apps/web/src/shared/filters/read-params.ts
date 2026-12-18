interface Issue {
  readonly path: readonly PropertyKey[];
}

/** What the `...FromParams` functions of the contracts answer. */
type Read<T> = { success: true; data: T } | { success: false; error: { readonly issues: readonly Issue[] } };

/** The contract names the end of a range that stands before its start; neither end means anything without the other then. */
const START_OF: Readonly<Record<string, string>> = { to: 'from', overdueMax: 'overdueMin' };

const only = (params: URLSearchParams, key: string): URLSearchParams => new URLSearchParams(params.getAll(key).map((value) => [key, value]));

/**
 * Reads a query string with a reader of the contracts. A parameter it refuses (an old bookmark, a link edited by hand) is
 * left out and every other one still counts: without this, one bad value showed all rows as if nothing was filtered.
 */
export function readParams<T>(params: URLSearchParams, read: (params: URLSearchParams) => Read<T>): T | null {
  const left = new URLSearchParams(params);
  for (;;) {
    const answer = read(left);
    if (answer.success) return answer.data;
    const named = answer.error.issues.map(({ path }) => String(path[0] ?? ''));
    const wrongAlone = named.filter((key) => !read(only(left, key)).success);
    const bad = (wrongAlone.length > 0 ? wrongAlone : named.flatMap((key) => [key, START_OF[key] ?? key])).filter((key) => left.has(key));
    if (bad.length === 0) return null;
    for (const key of bad) left.delete(key);
  }
}
