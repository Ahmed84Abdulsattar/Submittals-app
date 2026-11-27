import type { Hit } from './attack-client';
import { P2_MARKER, type World } from './world';

/**
 * What the attack suites assert on every reply and on the database: no server fault, no internals in the body, no data
 * of the project the caller may not see, and the other project's records untouched.
 */

/** Text that must never reach a client: stack frames, SQL / driver errors, hashes, connection strings. */
export const INTERNALS: readonly RegExp[] = [
  /\bat [\w$.<>]+ \(.*:\d+:\d+\)/, // stack frame
  /node_modules/,
  /PrismaClient|Prisma\w*Error|P20\d\d/,
  /syntax error at or near|unterminated quoted string|invalid input syntax for type|relation "\w+" does not exist/i,
  /\bpg_catalog\b|\bpg_sleep\b|information_schema/i,
  /\$argon2(id|i|d)\$/,
  /postgres(ql)?:\/\//i,
  /token_hash|password_hash|passwordHash/,
];

/** The reply text without the attacker's own input: a refusal may quote it ("Project \"' OR 1=1\" was not found"). */
export function withoutEcho(text: string, sent: readonly string[]): string {
  let out = text;
  // Longest first, and also each comma-separated part (list filters split "a,b" into ["a","b"] and echo them).
  // Also without leading apostrophes: a stored name comes back as `; SELECT pg_sleep(3)--` for `'; SELECT pg_sleep(3)--`.
  const variants = (v: string): string[] => [v, v.replace(/^'+/, '').trim(), ...v.split(',')];
  const values = [...new Set(sent.flatMap(variants))].filter((v) => v.length > 2).sort((a, b) => b.length - a.length);
  for (const value of values) {
    for (const form of [value, JSON.stringify(value).slice(1, -1), encodeURIComponent(value)]) out = out.split(form).join('');
  }
  return out;
}

export function leaksInternals(hit: Hit, sent: readonly string[] = []): RegExp | null {
  const text = withoutEcho(hit.text, sent);
  return INTERNALS.find((pattern) => pattern.test(text)) ?? null;
}

/** P2 (and the PENDING project) carry the marker; a non-admin reply that contains it, or P2's id or code, is a leak. */
export function leaksOtherProject(hit: Hit, world: World, sentText = ''): string | null {
  for (const needle of [P2_MARKER, world.ids.p2, world.ids.pending, world.ids.p2Submittal, world.ids.p2File]) {
    // A refusal may echo the id the caller sent ("Project <id> not found"): that is not a leak.
    if (sentText.includes(needle)) continue;
    if (hit.text.includes(needle)) return needle;
  }
  return null;
}

export interface Fingerprint {
  readonly p2Rows: number;
  readonly p2Files: string;
  readonly p2Runs: string;
  readonly p2Comments: number;
  readonly p2Attachments: number;
  readonly p2Name: string;
  readonly p2Members: string;
  readonly users: string;
  readonly tables: string;
  readonly roles: string;
}

/** The records an attack on "our" project must never change in the other one, plus the schema and the users. */
export async function fingerprint(world: World): Promise<Fingerprint> {
  const { prisma } = world.db;
  const p2 = world.ids.p2;
  const files = await prisma.sourceFile.findMany({ where: { projectId: p2 }, select: { id: true, status: true }, orderBy: { id: 'asc' } });
  const runs = await prisma.syncRun.findMany({ where: { projectId: p2 }, select: { id: true, status: true }, orderBy: { id: 'asc' } });
  const members = await prisma.projectMember.findMany({ where: { projectId: p2 }, select: { userId: true }, orderBy: { userId: 'asc' } });
  const users = await prisma.user.findMany({
    where: { id: { in: Object.values(world.ids.userIds) } },
    select: { email: true, role: true, status: true, passwordHash: true },
    orderBy: { email: 'asc' },
  });
  const tables = await prisma.$queryRawUnsafe<{ t: string }[]>(
    "SELECT string_agg(tablename || ':' || rowsecurity::text, ',' ORDER BY tablename) AS t FROM pg_tables WHERE schemaname = 'public'",
  );
  const roles = await prisma.$queryRawUnsafe<{ r: string }[]>(
    "SELECT string_agg(rolname || ':' || rolsuper::text || rolbypassrls::text, ',' ORDER BY rolname) AS r FROM pg_roles WHERE rolname LIKE 'innovo%'",
  );
  return {
    p2Rows: await prisma.submittalRow.count({ where: { projectId: p2, removedAt: null } }),
    p2Files: JSON.stringify(files),
    p2Runs: JSON.stringify(runs),
    p2Comments: await prisma.comment.count({ where: { projectId: p2 } }),
    p2Attachments: await prisma.attachment.count({ where: { projectId: p2 } }),
    p2Name: (await prisma.project.findUniqueOrThrow({ where: { id: p2 } })).name,
    p2Members: JSON.stringify(members),
    users: JSON.stringify(users),
    tables: tables[0]?.t ?? '',
    roles: roles[0]?.r ?? '',
  };
}

/** A short line for a failure list. */
export const describeHit = (what: string, hit: Hit): string => `${what} -> ${hit.status} ${hit.text.slice(0, 160)}`;
