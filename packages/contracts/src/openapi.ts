import { z } from 'zod';
import { ENDPOINTS, type Endpoint } from './endpoints';
import { PROBLEM_STATUS, ProblemDetailsSchema } from './problem';

/**
 * OpenAPI 3.1 document generated from the endpoint table and the Zod schemas (CONTRIBUTING.md 4.4). The committed
 * `openapi.json` is this function's output; the API serves it at /api/docs.
 */

type Json = Record<string, unknown>;

function jsonSchema(schema: z.ZodType): Json {
  // Transforms and refinements have no JSON form; the input side is what a client sends.
  const out = z.toJSONSchema(schema, {
    io: 'input',
    unrepresentable: 'any',
    target: 'draft-2020-12',
  }) as Json;
  delete out['$schema'];
  return out;
}

const PARAM_PATTERN = /\{(\w+)\}/g;

function pathParameters(path: string): Json[] {
  return [...path.matchAll(PARAM_PATTERN)].map((m) => ({
    name: m[1],
    in: 'path',
    required: true,
    schema: { type: 'string' },
  }));
}

function queryParameters(schema: z.ZodType | undefined): Json[] {
  if (!schema) return [];
  const object = jsonSchema(schema);
  const properties = (object['properties'] ?? {}) as Record<string, Json>;
  const required = new Set((object['required'] ?? []) as string[]);
  return Object.entries(properties).map(([name, prop]) => ({
    name,
    in: 'query',
    required: required.has(name),
    // Lists travel comma separated and `sort` as `field` or `-field` (docs/api/conventions.md section 3).
    schema: prop['type'] === 'object' || prop['type'] === 'array' ? { type: 'string' } : prop,
  }));
}

function requestBody(endpoint: Endpoint): Json | undefined {
  if (endpoint.multipart) {
    const fields = endpoint.body ? jsonSchema(endpoint.body) : { type: 'object', properties: {} };
    const properties = {
      ...((fields['properties'] ?? {}) as Json),
      file: { type: 'string', format: 'binary' },
    };
    return {
      required: true,
      content: { 'multipart/form-data': { schema: { ...fields, type: 'object', properties } } },
    };
  }
  if (!endpoint.body) return undefined;
  return { required: true, content: { 'application/json': { schema: jsonSchema(endpoint.body) } } };
}

function successResponse(endpoint: Endpoint): Json {
  const status = endpoint.status ?? 200;
  if (status === 204) return { description: 'No content' };
  if (endpoint.file) {
    const binary = { schema: { type: 'string', format: 'binary' } };
    const types = endpoint.fileTypes ?? ['application/octet-stream'];
    return {
      description: 'File download',
      content: Object.fromEntries(types.map((type) => [type, binary])),
    };
  }
  const schema = endpoint.response ? jsonSchema(endpoint.response) : { type: 'object' };
  return { description: 'Success', content: { 'application/json': { schema } } };
}

const problem = (status: number): Json => ({
  description: `Problem ${status}`,
  content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } } },
});

function errorStatuses(endpoint: Endpoint): number[] {
  const statuses = new Set<number>([PROBLEM_STATUS.INTERNAL]);
  if (endpoint.access !== 'public') statuses.add(PROBLEM_STATUS.UNAUTHENTICATED);
  if (endpoint.access !== 'public' && endpoint.access !== 'session')
    statuses.add(PROBLEM_STATUS.FORBIDDEN);
  if (endpoint.path.includes('{')) statuses.add(PROBLEM_STATUS.NOT_FOUND);
  if (endpoint.body || endpoint.query || endpoint.multipart)
    statuses.add(PROBLEM_STATUS.VALIDATION_FAILED);
  for (const code of endpoint.problems ?? []) statuses.add(PROBLEM_STATUS[code]);
  return [...statuses].sort();
}

function operation(endpoint: Endpoint): Json {
  const responses: Json = { [String(endpoint.status ?? 200)]: successResponse(endpoint) };
  for (const status of errorStatuses(endpoint)) responses[String(status)] = problem(status);
  const body = requestBody(endpoint);
  return {
    tags: [endpoint.tag],
    summary: endpoint.summary,
    operationId: `${endpoint.method}${endpoint.path.replace(/[{}]/g, '').replace(/[/.-](\w)/g, (_, c: string) => c.toUpperCase())}`,
    // The permission the API checks for the route; `public` has none.
    'x-permission': endpoint.access,
    parameters: [...pathParameters(endpoint.path), ...queryParameters(endpoint.query)],
    ...(body ? { requestBody: body } : {}),
    responses,
    ...(endpoint.access === 'public' ? { security: [] } : {}),
  };
}

export function buildOpenApi(version: string): Json {
  const paths: Record<string, Json> = {};
  for (const endpoint of ENDPOINTS) {
    (paths[endpoint.path] ??= {})[endpoint.method] = operation(endpoint);
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Innovo Submittals API', version },
    servers: [{ url: '/api' }],
    security: [{ sessionCookie: [] }],
    paths,
    components: {
      securitySchemes: {
        sessionCookie: { type: 'apiKey', in: 'cookie', name: 'innovo_session' },
      },
      schemas: { Problem: jsonSchema(ProblemDetailsSchema) },
    },
  };
}
