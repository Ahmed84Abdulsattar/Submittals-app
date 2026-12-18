/**
 * JSON-serialisable data. Event payloads and job data must be plain data (ids, codes, ISO date strings) so they
 * can cross a process boundary later (pg-boss job, Postgres NOTIFY relay) without changing any publisher.
 * Declare payloads with `type X = { ... }` (type aliases satisfy the index signature; interfaces do not).
 */
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | readonly JsonValue[] | JsonObject;
export type JsonObject = { readonly [key: string]: JsonValue };

/** The value as it would be read back from a JSON column: dates become text, undefined fields go away. */
export const plainJson = (value: unknown): Exclude<JsonValue, null> => JSON.parse(JSON.stringify(value)) as Exclude<JsonValue, null>;
