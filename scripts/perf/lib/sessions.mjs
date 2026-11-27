// Signed-in sessions for the virtual users. Locally: the seeded accounts (state.json) by role share; remotely (Azure):
// one read-only test account signed in a few times (the sign-in limit is 100 per client address per 15 minutes per
// replica, so remote runs keep sessions few and reuse them). Sessions are cached in var/perf/<name>/sessions.json
// and reused while the API still accepts them, so repeated runs do not sign in again.
import { resolve } from 'node:path';
import { prng, readJsonIfExists, stackDir, writeJson } from './common.mjs';
import { login, request } from './http.mjs';

/** Share of signed-in users by role in the 3,000-employee model (most people read; few manage). */
export const ROLE_SHARE = { VIEWER: 45, ENGINEER: 45, TECHNICAL_MANAGER: 8, ADMIN: 2 };

const toBench = (email, password, session, projectIds) => ({
  email,
  password,
  role: session.me.role,
  cookie: session.cookie,
  csrf: session.headers['x-csrf-token'],
  projectIds,
});

async function stillValid(baseUrl, cached) {
  if (cached === null || cached.length === 0) return false;
  try {
    await request(baseUrl, 'GET', '/api/me', { cookie: cached[0].cookie });
    return true;
  } catch {
    return false;
  }
}

async function inParallel(items, size, work) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await work(items[i]);
    }
  }));
  return out;
}

/** `count` sessions; `roles` limits the accounts (e.g. ['ADMIN'] for portfolio-wide scenarios). */
export async function localSessions({ name, baseUrl, state, count, roles, cacheKey, seed = 5 }) {
  const file = resolve(stackDir(name), 'sessions.json');
  const cache = readJsonIfExists(file) ?? {};
  const key = cacheKey ?? `${(roles ?? ['mix']).join('+')}-${count}`;
  if (await stillValid(baseUrl, cache[key] ?? null)) return cache[key];
  const rng = prng(seed);
  const accounts = [{ ...state.admin, role: 'ADMIN', projectIds: state.projects.map((p) => p.id) }, ...state.users];
  const pickable = (role) => accounts.filter((a) => a.role === role);
  const chosen = Array.from({ length: count }, () => {
    const role = roles === undefined ? rng.weighted(ROLE_SHARE) : rng.pick(roles);
    return rng.pick(pickable(role));
  });
  const sessions = await inParallel(chosen, 6, async (a) => toBench(a.email, a.password, await login(baseUrl, a.email, a.password), a.projectIds));
  cache[key] = sessions;
  writeJson(file, cache);
  return sessions;
}

/** Remote target: `count` sessions of one account (the read-only test user); every session sees the same projects. */
export async function remoteSessions({ baseUrl, email, password, count, projectIds }) {
  const sessions = [];
  for (let i = 0; i < count; i += 1) sessions.push(toBench(email, password, await login(baseUrl, email, password), projectIds));
  return sessions;
}
