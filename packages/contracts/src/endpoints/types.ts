import type { z } from 'zod';
import type { ProblemCode } from '../problem';
import type { Permission } from '../reference';

/**
 * Who may call an endpoint: `public` (no session), `session` (any signed-in user, even one that must change the
 * password) or one permission checked by the API at the edge (docs/api/conventions.md section 7).
 */
export type EndpointAccess = 'public' | 'session' | Permission;

export interface Endpoint {
  readonly method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  /** Path under `/api`, OpenAPI style: `/projects/{projectId}/submittals`. */
  readonly path: string;
  readonly tag: string;
  readonly summary: string;
  readonly access: EndpointAccess;
  readonly query?: z.ZodType;
  readonly body?: z.ZodType;
  /** The body is a multipart form: `body` describes its text fields and a binary `file` part is added. */
  readonly multipart?: boolean;
  readonly response?: z.ZodType;
  /** Success status, default 200 (201 created, 202 accepted, 204 no content). */
  readonly status?: 200 | 201 | 202 | 204;
  /** The answer is a file download (xlsx, pdf, attachment bytes). */
  readonly file?: boolean;
  /** Content types a `file` answer can have (default `application/octet-stream`). */
  readonly fileTypes?: readonly string[];
  /** Problems beyond the usual ones (401 / 403 / 404 / 400 / 500) the route can answer, for the OpenAPI file. */
  readonly problems?: readonly ProblemCode[];
}
