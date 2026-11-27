import type { Permission } from '@innovo/contracts';
import type { IsoDate } from '@innovo/domain';
import type { JsonBodyType } from 'msw';
import { HttpResponse } from 'msw/http';
import type { ZodType } from 'zod';
import { requirePermission, visibleProject } from './auth';
import { allowLogEditsFromEnv, devToolsEnabled } from './config';
import type { MockDb } from './db';
import { MockProblem, fieldProblems, toResponse } from './problem';
import type { StoredProject, StoredUser } from './stored';
import { SESSION_LOGGED_OUT, USER_HEADER, loadUser, seedUsers } from './users';

/** The caller and the project a request is about, after the permission and membership checks. */
export interface Scope {
  readonly user: StoredUser;
  readonly project: StoredProject;
}

/** Everything a handler needs. Clock and id source are injectable so tests are deterministic. */
export interface HandlerContext {
  readonly db: MockDb;
  today(): IsoDate;
  nowIso(): string;
  newId(): string;
  /** Resolves once the demo data exists (first request seeds it). */
  ready(): Promise<void>;
  /** Forgets that the demo data was seeded and seeds it again (after a reset). */
  reseed(): Promise<void>;
  /** The corrections kill switch (ALLOW_LOG_EDITS): the runtime override, else the environment default. */
  allowLogEdits(): Promise<boolean>;
  /**
   * The user of the request: the `x-mock-user` header (tests), else the login session. 401 before anybody logged in,
   * after logout, and for a disabled account.
   */
  caller(request: Request): Promise<StoredUser>;
  /** Runs a handler body: waits for the seed and turns failures into problem+json. */
  respond(run: () => Promise<Response>): Promise<Response>;
  /** Checks the permission, then that the project exists and the caller may see it (404 otherwise). */
  scope(request: Request, projectId: string, permission: Permission): Promise<Scope>;
}

export interface ContextDeps {
  readonly db: MockDb;
  readonly now: () => Date;
  readonly newId: () => string;
  /** Fills an empty store with the demo projects; called once, by the first request. */
  readonly seed: (ctx: HandlerContext) => Promise<void>;
}

/** Routes a user with a temporary password may still call (ADR-0013). */
const PASSWORD_CHANGE_ROUTES: readonly string[] = [
  'GET /api/me',
  'POST /api/auth/change-password',
  'POST /api/auth/logout',
];

async function callerOf(db: MockDb, request: Request): Promise<StoredUser> {
  const session = await db.sessionUserId();
  const impersonated = devToolsEnabled() ? request.headers.get(USER_HEADER) : null;
  const id = impersonated ?? session;
  if (id === null || id === SESSION_LOGGED_OUT)
    throw new MockProblem('UNAUTHENTICATED', 'Not signed in.');
  const user = await loadUser(db, id);
  if (user.status === 'DISABLED')
    throw new MockProblem('UNAUTHENTICATED', 'The account is disabled.');
  const route = `${request.method} ${new URL(request.url).pathname}`;
  if (user.mustChangePassword && !PASSWORD_CHANGE_ROUTES.includes(route))
    throw new MockProblem('PASSWORD_CHANGE_REQUIRED', 'Change the temporary password first.');
  return user;
}

export function createContext(deps: ContextDeps): HandlerContext {
  const { db, now, newId } = deps;
  let seeded: Promise<void> | null = null;
  const ctx: HandlerContext = {
    db,
    today: () => now().toISOString().slice(0, 10),
    nowIso: () => now().toISOString(),
    newId,
    ready: () => {
      seeded ??= db.isSeeded().then(async (done) => {
        await seedUsers(db);
        if (!done) await deps.seed(ctx);
      });
      seeded.catch(() => {
        seeded = null;
      });
      return seeded;
    },
    reseed: () => {
      seeded = null;
      return ctx.ready();
    },
    allowLogEdits: async () => (await db.configOverride()) ?? allowLogEditsFromEnv,
    caller: (request) => callerOf(db, request),
    respond: (run) =>
      toResponse(async () => {
        await ctx.ready();
        return run();
      }),
    scope: async (request, projectId, permission) => {
      const user = await ctx.caller(request);
      requirePermission(user, permission);
      return { user, project: visibleProject(user, await db.projects(), projectId) };
    },
  };
  return ctx;
}

export type RouteParams = Readonly<Record<string, string | readonly string[] | undefined>>;

export function param(params: RouteParams, name: string): string {
  const value = params[name];
  if (typeof value !== 'string')
    throw new MockProblem('VALIDATION_FAILED', `Missing path parameter ${name}.`);
  return value;
}

/** Reads and validates a JSON body; an invalid body is a 400 with the offending paths. */
export async function readBody<T>(request: Request, schema: ZodType<T>): Promise<T> {
  const raw: unknown = await request.json().catch(() => undefined);
  const parsed = schema.safeParse(raw ?? {});
  if (!parsed.success)
    throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(parsed.error));
  return parsed.data;
}

/** Reads the multipart form of an upload; a body that is not a form is a 400. */
export async function readForm(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    throw new MockProblem('VALIDATION_FAILED', 'Expected a multipart form with a file.');
  }
}

/** The uploaded file of a form, or a 400 naming the missing field. */
export function formFile(form: FormData, name = 'file'): File {
  const value = form.get(name);
  if (!(value instanceof File)) {
    throw new MockProblem('VALIDATION_FAILED', 'A file is required.', [
      { path: name, message: 'A file is required.' },
    ]);
  }
  return value;
}

export const created = (body: JsonBodyType) => HttpResponse.json(body, { status: 201 });
/** 202: the work was accepted (uploads); the mock has finished it already, but clients poll the run. */
export const accepted = (body: JsonBodyType) => HttpResponse.json(body, { status: 202 });
