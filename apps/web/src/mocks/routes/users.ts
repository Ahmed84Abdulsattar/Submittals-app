import { CreateUserSchema, UpdateUserSchema, type CreatedUser } from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { requirePermission } from '../auth';
import { created, param, readBody, type HandlerContext } from '../context';
import { MockProblem, notFound } from '../problem';
import { changePassword, clearAttempts, login } from '../sign-in';
import type { StoredUser } from '../stored';
import {
  SESSION_LOGGED_OUT,
  allowedEmailDomain,
  generateTemporaryPassword,
  hasAllowedDomain,
  hashPassword,
  normaliseEmail,
  toUser,
} from '../users';

async function replaceUser(ctx: HandlerContext, next: StoredUser): Promise<void> {
  const users = await ctx.db.users();
  await ctx.db.saveUsers(users.map((u) => (u.id === next.id ? next : u)));
}

/** Members must be known projects; an unknown id is a 400 on `projectIds`. */
async function checkProjects(ctx: HandlerContext, projectIds: readonly string[]): Promise<void> {
  const known = new Set((await ctx.db.projects()).map((p) => p.id));
  const unknown = projectIds.filter((id) => !known.has(id));
  if (unknown.length > 0) {
    throw new MockProblem('VALIDATION_FAILED', undefined, [
      { path: 'projectIds', message: `Unknown projects: ${unknown.join(', ')}` },
    ]);
  }
}

/** Sets the projects the user is a member of (all projects are rewritten, so removals take effect too). */
async function setMemberships(
  ctx: HandlerContext,
  userId: string,
  projectIds: readonly string[],
): Promise<void> {
  await checkProjects(ctx, projectIds);
  const wanted = new Set(projectIds);
  const projects = await ctx.db.projects();
  await ctx.db.saveProjects(
    projects.map((p) => {
      const others = p.memberIds.filter((id) => id !== userId);
      return { ...p, memberIds: wanted.has(p.id) ? [...others, userId] : others };
    }),
  );
}

async function createUser(ctx: HandlerContext, request: Request): Promise<CreatedUser> {
  requirePermission(await ctx.caller(request), 'users:manage');
  const input = await readBody(request, CreateUserSchema);
  const email = normaliseEmail(input.email);
  if (!hasAllowedDomain(email)) {
    throw new MockProblem(
      'EMAIL_DOMAIN_NOT_ALLOWED',
      `E-mail must end with @${allowedEmailDomain}.`,
      [
        {
          path: 'email',
          message: `Must end with @${allowedEmailDomain}`,
          code: 'EMAIL_DOMAIN_NOT_ALLOWED',
        },
      ],
    );
  }
  const users = await ctx.db.users();
  if (users.some((u) => u.email === email)) {
    throw new MockProblem('EMAIL_TAKEN', 'An account with this e-mail already exists.');
  }
  await checkProjects(ctx, input.projectIds);
  const temporaryPassword = generateTemporaryPassword(email);
  const user: StoredUser = {
    id: ctx.newId(),
    name: input.name,
    email,
    role: input.role,
    status: 'ACTIVE',
    mustChangePassword: true,
    passwordHash: await hashPassword(temporaryPassword),
  };
  await ctx.db.saveUsers([...users, user]);
  await setMemberships(ctx, user.id, input.projectIds);
  return { user: toUser(user, await ctx.db.projects()), temporaryPassword };
}

/** Administrators cannot disable or demote themselves (the API's OWN_ACCOUNT rule). */
function ownAccount(path: 'status' | 'role'): MockProblem {
  const message =
    path === 'status'
      ? 'You cannot disable your own account. Ask another administrator.'
      : 'You cannot change your own role. Ask another administrator.';
  return new MockProblem('CONFLICT', message, [{ path, message, code: 'OWN_ACCOUNT' }]);
}

async function updateUser(ctx: HandlerContext, request: Request, userId: string) {
  const caller = await ctx.caller(request);
  requirePermission(caller, 'users:manage');
  const input = await readBody(request, UpdateUserSchema);
  const users = await ctx.db.users();
  const current = users.find((u) => u.id === userId);
  if (!current) throw notFound(`User "${userId}"`);
  const next: StoredUser = {
    ...current,
    name: input.name ?? current.name,
    role: input.role ?? current.role,
    status: input.status ?? current.status,
  };
  const wasAdmin = current.role === 'ADMIN' && current.status === 'ACTIVE';
  const stillAdmin = next.role === 'ADMIN' && next.status === 'ACTIVE';
  if (wasAdmin && !stillAdmin && caller.id === userId) throw ownAccount(input.status === 'DISABLED' ? 'status' : 'role');
  const otherAdmins = users.some(
    (u) => u.id !== userId && u.role === 'ADMIN' && u.status === 'ACTIVE',
  );
  if (wasAdmin && !stillAdmin && !otherAdmins) {
    throw new MockProblem('CONFLICT', 'The last active admin cannot be disabled or demoted.');
  }
  if (input.projectIds !== undefined) await setMemberships(ctx, userId, input.projectIds);
  await replaceUser(ctx, next);
  return toUser(next, await ctx.db.projects());
}

async function resetPassword(ctx: HandlerContext, request: Request, userId: string) {
  requirePermission(await ctx.caller(request), 'users:manage');
  const current = (await ctx.db.users()).find((u) => u.id === userId);
  if (!current) throw notFound(`User "${userId}"`);
  const temporaryPassword = generateTemporaryPassword(current.email);
  await replaceUser(ctx, {
    ...current,
    passwordHash: await hashPassword(temporaryPassword),
    mustChangePassword: true,
  });
  await clearAttempts(ctx, current.email);
  return { temporaryPassword };
}

/** Accounts (admin) and sign-in (ADR-0013). */
export function userHandlers(ctx: HandlerContext) {
  return [
    http.get('*/api/users', ({ request }) =>
      ctx.respond(async () => {
        requirePermission(await ctx.caller(request), 'users:manage');
        const projects = await ctx.db.projects();
        const items = (await ctx.db.users()).map((u) => toUser(u, projects));
        return HttpResponse.json({ items: items.sort((a, b) => a.email.localeCompare(b.email)) });
      }),
    ),

    http.post('*/api/users', ({ request }) =>
      ctx.respond(async () => created(await createUser(ctx, request))),
    ),

    http.patch('*/api/users/:userId', ({ request, params }) =>
      ctx.respond(async () =>
        HttpResponse.json(await updateUser(ctx, request, param(params, 'userId'))),
      ),
    ),

    http.post('*/api/users/:userId/reset-password', ({ request, params }) =>
      ctx.respond(async () =>
        HttpResponse.json(await resetPassword(ctx, request, param(params, 'userId'))),
      ),
    ),

    http.post('*/api/auth/login', ({ request }) =>
      ctx.respond(async () => HttpResponse.json(await login(ctx, request))),
    ),

    http.post('*/api/auth/logout', () =>
      ctx.respond(async () => {
        await ctx.db.setSessionUser(SESSION_LOGGED_OUT);
        return new HttpResponse(null, { status: 204 });
      }),
    ),

    http.post('*/api/auth/change-password', ({ request }) =>
      ctx.respond(async () => {
        await changePassword(ctx, request);
        return new HttpResponse(null, { status: 204 });
      }),
    ),
  ];
}
