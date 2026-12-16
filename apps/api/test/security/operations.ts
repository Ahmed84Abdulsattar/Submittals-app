import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROLE_PERMISSIONS, type Role } from '@innovo/contracts';
import type { Method } from './attack-client';
import type { WorldIds } from './world';

/**
 * Every operation of packages/contracts/openapi.json (the generated contract, ADR-0006) with its permission and its
 * injection points, so the attack suites cover new endpoints without being edited: a route added to the contract is
 * attacked on the next run.
 */
export type FieldKind = 'string' | 'string[]' | 'other';

export interface InjectionPoint {
  readonly in: 'path' | 'query' | 'body';
  readonly name: string;
  readonly kind: FieldKind;
}

export interface Operation {
  readonly method: Method;
  /** OpenAPI path, e.g. `/projects/{projectId}/submittals`. */
  readonly path: string;
  readonly permission: string;
  readonly multipart: boolean;
  readonly points: readonly InjectionPoint[];
  readonly key: string;
}

interface Schema {
  readonly $ref?: string;
  readonly type?: string | string[];
  readonly items?: Schema;
  readonly anyOf?: readonly Schema[];
  readonly properties?: Readonly<Record<string, Schema>>;
}
interface RawParameter {
  readonly name: string;
  readonly in: string;
  readonly schema?: Schema;
}
interface RawOperation {
  readonly 'x-permission'?: string;
  readonly parameters?: readonly RawParameter[];
  readonly requestBody?: { readonly content: Readonly<Record<string, { readonly schema: Schema }>> };
}
interface Document {
  readonly paths: Readonly<Record<string, Readonly<Record<string, RawOperation>>>>;
  readonly components: { readonly schemas: Readonly<Record<string, Schema>> };
}

const OPENAPI = resolve(import.meta.dirname, '../../../../packages/contracts/openapi.json');
const doc = JSON.parse(readFileSync(OPENAPI, 'utf8')) as Document;

const deref = (schema: Schema | undefined): Schema => {
  if (schema?.$ref === undefined) return schema ?? {};
  return doc.components.schemas[schema.$ref.split('/').pop() ?? ''] ?? {};
};

function kindOf(raw: Schema | undefined): FieldKind {
  const schema = deref(raw);
  const types = [schema.type, ...(schema.anyOf ?? []).map((s) => deref(s).type)].flat();
  if (types.includes('string')) return 'string';
  if (types.includes('array') && deref(schema.items).type === 'string') return 'string[]';
  return 'other';
}

function bodyPoints(raw: RawOperation): { multipart: boolean; points: InjectionPoint[] } {
  const content = raw.requestBody?.content ?? {};
  const [type = '', media] = Object.entries(content)[0] ?? [];
  const properties = deref(media?.schema).properties ?? {};
  const points = Object.entries(properties)
    .filter(([name]) => name !== 'file')
    .map(([name, schema]): InjectionPoint => ({ in: 'body', name, kind: kindOf(schema) }));
  return { multipart: type.startsWith('multipart/'), points };
}

export function operations(): Operation[] {
  const out: Operation[] = [];
  for (const [path, methods] of Object.entries(doc.paths)) {
    for (const [method, raw] of Object.entries(methods)) {
      const params = (raw.parameters ?? [])
        .filter((p) => p.in === 'path' || p.in === 'query')
        .map((p): InjectionPoint => ({ in: p.in as 'path' | 'query', name: p.name, kind: kindOf(p.schema) }));
      const body = bodyPoints(raw);
      out.push({
        method: method as Method,
        path,
        permission: raw['x-permission'] ?? 'MISSING',
        multipart: body.multipart,
        points: [...params, ...body.points],
        key: `${method.toUpperCase()} ${path}`,
      });
    }
  }
  return out;
}

/** Real ids of the world for every path parameter name of the contract; P1 ("ours") by default. */
export function pathValues(ids: WorldIds, project: 'p1' | 'p2' = 'p1'): Readonly<Record<string, string>> {
  const ours = project === 'p1';
  return {
    projectId: ours ? ids.p1 : ids.p2,
    submittalId: ours ? ids.p1Submittal : ids.p2Submittal,
    fileId: ours ? ids.p1File : ids.p2File,
    runId: ours ? ids.p1Run : ids.p2Run,
    attachmentId: ours ? ids.p1Attachment : ids.p2Attachment,
    correctionId: '00000000-0000-4000-8000-000000000001',
    uploadId: '00000000-0000-4000-8000-000000000002',
    userId: ids.targetUser,
    lessonId: ids.lesson,
    issueId: ids.issue,
    ideaId: ids.idea,
    commentId: ids.ideaComment,
    month: '2026-09',
    subcontractorKey: 'unknown-subcon',
    mergeId: '00000000-0000-4000-8000-000000000005',
  };
}

/** Fills `{name}` placeholders; `override` replaces one parameter with a raw (already encoded) value. */
export function fillPath(path: string, values: Readonly<Record<string, string>>, override?: { name: string; value: string }): string {
  return path.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (override?.name === name) return override.value;
    const value = values[name];
    if (value === undefined) throw new TypeError(`no sample value for path parameter ${name}`);
    return encodeURIComponent(value);
  });
}

/** A valid body per operation (so the injected field is the only bad one); operations not listed send `{}`. */
const BODIES: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  'POST /auth/login': { email: 'nobody@innovogroup.com', password: 'Not-the-password-1!' },
  'POST /users': { email: 'pen-new@innovogroup.com', name: 'Pen New', role: 'VIEWER', projectIds: [] },
  'PATCH /users/{userId}': { name: 'Pen Target' },
  'POST /review-rows/decisions': { decision: 'REJECTED', ids: ['00000000-0000-4000-8000-000000000004'] },
  'PATCH /projects/{projectId}': { name: 'Our Tower' },
  'POST /imports/{uploadId}/commit': { logType: 'MS', projectCode: 'i901' },
  'POST /lessons': { title: 'L', date: '2026-10-01', description: 'd', recommendation: 'r' },
  'PATCH /lessons/{lessonId}': { title: 'L' },
  'POST /lessons/{lessonId}/review': { decision: 'return', note: 'n', expectedUpdatedAt: '2026-01-01T00:00:00.000Z' },
  'PUT /lessons/{lessonId}/change': { title: 'L', date: '2026-10-01', description: 'd', recommendation: 'r' },
  'POST /projects': { code: 'i990', name: 'Pen project' },
  'POST /projects/{projectId}/approve': { userIds: [] },
  'PUT /projects/{projectId}/members': { userIds: [] },
  'PATCH /projects/{projectId}/image': { focalX: 0.5, focalY: 0.5 },
  'POST /projects/{projectId}/submittals/{submittalId}/corrections': { field: 'title', value: 'x', reason: 'Pen test correction reason' },
  'POST /projects/{projectId}/corrections/{correctionId}/withdraw': { reason: 'Pen test withdraw reason' },
  'POST /projects/{projectId}/corrections/{correctionId}/resolve': { decision: 'KEEP_CORRECTION', reason: 'Pen test resolve reason' },
  'POST /projects/{projectId}/submittals/{submittalId}/comments': { body: 'pen comment' },
  'POST /subcontractor-merges': { from: 'Pen Subcon', into: 'Pen Subcontracting', reason: 'Pen test merge reason' },
  'POST /subcontractor-merges/{mergeId}/undo': { reason: 'Pen test undo reason' },
  'POST /issues': { type: 'CONCERN', title: 'Pen issue' },
  'PATCH /issues/{issueId}': { title: 'Pen issue' },
  'POST /ideas': { title: 'Pen idea', description: 'd' },
  'PATCH /ideas/{ideaId}': { title: 'Pen idea' },
  'PUT /ideas/{ideaId}/status': { status: 'UNDER_REVIEW' },
  'POST /ideas/{ideaId}/comments': { text: 'pen comment' },
  'POST /projects/{projectId}/snapshots/{month}/close': { logType: 'MS' },
  'POST /projects/{projectId}/snapshots/{month}/reclose': { logType: 'MS', reason: 'Pen test reclose reason' },
  'POST /projects/{projectId}/sync': { logType: 'MS' },
  'POST /projects/{projectId}/legacy-mapping': { uploadId: '00000000-0000-4000-8000-000000000003', logType: 'MS', sheet: 'S', headerRow: 1, columns: {} },
};

export const bodyOf = (op: Operation): Record<string, unknown> => ({ ...(BODIES[op.key] ?? {}) });

/** Text fields of a multipart operation (the file itself is sent by the caller). */
export const multipartFieldsOf = (op: Operation): Record<string, string> =>
  op.path.endsWith('/legacy-files') ? { logType: 'MS' } : {};

/** Whether a role holds the operation's permission (ROLE_PERMISSIONS of packages/contracts, the API's own table). */
export function allowed(role: Role, op: Operation): boolean {
  if (op.permission === 'public' || op.permission === 'session') return true;
  return (ROLE_PERMISSIONS[role] as readonly string[]).includes(op.permission);
}
