import type { z } from 'zod';

/**
 * Wire format of list queries (docs/api/conventions.md section 3):
 * `?page=2&type=MATERIAL&status=B,UR&sort=-submittedAt&q=roof`.
 * Shared by the web client (to build the URL), the mock handlers and the future NestJS pipe (to read it).
 */

export interface QueryShape {
  /** Params whose value is a comma-separated list. */
  readonly listKeys: readonly string[];
  /** Params whose value is an integer. */
  readonly numberKeys: readonly string[];
  /** The param holding `field` or `-field`. */
  readonly sortKey: string;
}

type RawQuery = Record<string, unknown>;

/** The values of one filter travel comma separated, so a comma inside a value ("Curtain Wall, Windows") is written as `%2C`. */
const escapeComma = (value: string): string => value.replace(/%(?=2C|25)/gi, '%25').replaceAll(',', '%2C');
const unescapeComma = (value: string): string => value.replace(/%2C/gi, ',').replace(/%25/g, '%');

/** The text of a list parameter, for links that set one by hand. */
export const listParam = (values: readonly string[]): string => values.map(escapeComma).join(',');

/** Turns a validated query object into URL params. Undefined and empty values are left out. */
export function queryToParams(query: object, shape: QueryShape): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query as RawQuery)) {
    if (value === undefined || value === null) continue;
    if (key === shape.sortKey) {
      const sort = value as { field: string; direction: 'asc' | 'desc' };
      params.set(key, `${sort.direction === 'desc' ? '-' : ''}${sort.field}`);
    } else if (Array.isArray(value)) {
      if (value.length > 0) params.set(key, listParam(value.map(String)));
    } else {
      params.set(key, String(value));
    }
  }
  return params;
}

/** Reads URL params into the object shape and validates it. Unknown params fail validation (strict schema). */
export function queryFromParams<S extends z.ZodType>(
  params: URLSearchParams,
  shape: QueryShape,
  schema: S,
): z.ZodSafeParseResult<z.output<S>> {
  const raw: RawQuery = {};
  for (const [key, value] of params.entries()) {
    if (shape.listKeys.includes(key)) raw[key] = value.split(',').filter((part) => part !== '').map(unescapeComma);
    else if (key in raw) raw[key] = repeated(raw[key], value);
    else if (shape.numberKeys.includes(key)) raw[key] = Number(value);
    else if (key === shape.sortKey) raw[key] = parseSort(value);
    else raw[key] = value;
  }
  return schema.safeParse(raw);
}

/** A single-value param sent twice (`logType=SD&logType=MS`) becomes a list, so the schema rejects it (400), never "last wins". */
function repeated(previous: unknown, value: string): unknown[] {
  return [...(Array.isArray(previous) ? previous : [previous]), value];
}

function parseSort(value: string): { field: string; direction: 'asc' | 'desc' } {
  return value.startsWith('-')
    ? { field: value.slice(1), direction: 'desc' }
    : { field: value, direction: 'asc' };
}
