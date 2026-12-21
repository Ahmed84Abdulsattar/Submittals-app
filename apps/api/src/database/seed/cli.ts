import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createPrismaClient, type PrismaClient } from '../create-prisma-client';
import { createFirstAdmin, type FirstAdminResult } from './admin-create';
import { resetAdminPassword } from './admin-reset';
import { findApiRoot, runPrismaMigrate } from './migrate';
import { parseReferenceLists } from './parse-reference-lists';
import { seedReferenceLists } from './reference-seed';
import { readSeedEnv, type SeedEnv } from './seed-env';

/**
 * The one database CLI (D58), production and development: `node dist/db.js <command>` in the image, from source
 * `tsx src/database/seed/cli.ts <command>` (`pnpm db:seed` = `seed --admin`, `pnpm --filter @innovo/api db:reset-admin`):
 *   migrate                      prisma migrate deploy; exit code 0 = schema up to date (Container Apps Job, deploy script)
 *   migrate:status               prisma migrate status; non-zero while migrations are pending
 *   seed [--admin]               reference lists of the unified template (idempotent); with --admin also the first ADMIN
 *                                (SEED_ADMIN_EMAIL, default admin@<ALLOWED_EMAIL_DOMAIN>) unless an administrator exists
 *   admin:create --email <a> [--name <n>]   first ADMIN, temporary password printed once; exit 3 when an admin exists
 *   admin:reset [--email <a>]    break-glass reset of an administrator password (ADR-0013)
 * Reads DATABASE_URL, ALLOWED_EMAIL_DOMAIN, REFERENCE_DATA_DIR, SEED_ADMIN_EMAIL / SEED_ADMIN_NAME (seed --admin); every
 * one has a development default (seed-env.ts). Never prints a connection string.
 */

/** Exit code of `admin:create` when an administrator already exists: scripts may treat it as "nothing to do". */
export const EXIT_ADMIN_EXISTS = 3;

type Command = (env: SeedEnv, args: readonly string[]) => Promise<number>;

const withPrisma = async (env: SeedEnv, work: (prisma: PrismaClient) => Promise<number>): Promise<number> => {
  // Runs as the migrator role (ADR-0019): its connections act as SYSTEM under row-level security.
  const prisma = createPrismaClient(env.databaseUrl, { sessionRole: 'SYSTEM' });
  try {
    return await work(prisma);
  } finally {
    await prisma.$disconnect();
  }
};

const options = (args: readonly string[]) =>
  parseArgs({ args: [...args], options: { email: { type: 'string' }, name: { type: 'string' } }, strict: true }).values;

const seedOptions = (args: readonly string[]) =>
  parseArgs({ args: [...args], options: { admin: { type: 'boolean' } }, strict: true }).values;

const seedReferenceData = async (prisma: PrismaClient, env: SeedEnv): Promise<void> => {
  const files = ['sd-lists.csv', 'ms-lists.csv', 'disciplines.csv'];
  const [sd, ms, disciplines] = await Promise.all(files.map((f) => readFile(resolve(env.referenceDataDir, f), 'utf8')));
  const summary = await seedReferenceLists(prisma, parseReferenceLists(sd ?? '', ms ?? '', disciplines ?? ''));
  console.log(
    `Reference lists (unified-v1): ${summary.disciplines} disciplines (${summary.disciplineVariants} variants), ` +
      `${summary.groups} groups, ${summary.categories} categories, ${summary.materialItems} material items, ` +
      `${summary.statusCodes} status codes.`,
  );
};

const REFUSALS: Readonly<Record<string, string>> = {
  ADMIN_EXISTS: 'An administrator already exists; nothing changed. Use admin:reset for a lost password.',
  EMAIL_TAKEN: 'A user with this e-mail already exists; nothing changed.',
  EMAIL_INVALID: 'That is not a valid e-mail address.',
  EMAIL_DOMAIN_NOT_ALLOWED: 'The e-mail must be in ALLOWED_EMAIL_DOMAIN.',
};

/** The only place the one-time password is printed (scripts/dev/live-stack.mjs reads the `e-mail:` and `password:` lines). */
const printCreated = (result: Extract<FirstAdminResult, { created: true }>): void => {
  console.log('First administrator created. The temporary password is shown once and stored nowhere:');
  console.log(`  e-mail:   ${result.email}`);
  console.log(`  password: ${result.password}`);
  console.log('Sign in and change it now: it must be changed at the first sign-in.');
};

/** `seed --admin` (development, `pnpm db:seed`): an existing administrator is "nothing to do", so re-running succeeds. */
const seed: Command = (env, args) => {
  const { admin } = seedOptions(args);
  return withPrisma(env, async (prisma) => {
    await seedReferenceData(prisma, env);
    if (admin !== true) return 0;
    const input = { email: env.adminEmail, name: env.adminName, allowedDomain: env.allowedDomain };
    const result = await createFirstAdmin(prisma, input);
    if (result.created) printCreated(result);
    else if (result.reason === 'ADMIN_EXISTS') console.log('An administrator already exists; nothing changed.');
    else console.error(REFUSALS[result.reason] ?? result.reason);
    return result.created || result.reason === 'ADMIN_EXISTS' ? 0 : 1;
  });
};

const adminCreate: Command = (env, args) => {
  const { email, name } = options(args);
  if (email === undefined) {
    console.error('Usage: admin:create --email <name@domain> [--name "Full Name"]');
    return Promise.resolve(2);
  }
  return withPrisma(env, async (prisma) => {
    const result = await createFirstAdmin(prisma, { email, name: name ?? 'Administrator', allowedDomain: env.allowedDomain });
    if (!result.created) {
      console.error(REFUSALS[result.reason] ?? result.reason);
      return result.reason === 'ADMIN_EXISTS' ? EXIT_ADMIN_EXISTS : 1;
    }
    printCreated(result);
    return 0;
  });
};

const adminReset: Command = (env, args) =>
  withPrisma(env, async (prisma) => {
    const result = await resetAdminPassword(prisma, options(args).email);
    if (!result.reset) {
      console.error(result.reason === 'NO_ADMIN' ? 'No administrator found; use admin:create.' : 'That user is not an administrator.');
      return 1;
    }
    console.log('Administrator password reset. Shown once, stored nowhere:');
    console.log(`  e-mail:   ${result.email}`);
    console.log(`  password: ${result.password}`);
    console.log('All sessions of this account were signed out; the password must be changed at the next sign-in.');
    return 0;
  });

const COMMANDS: Readonly<Record<string, Command>> = {
  migrate: () => runPrismaMigrate('deploy', findApiRoot(import.meta.dirname)),
  'migrate:status': () => runPrismaMigrate('status', findApiRoot(import.meta.dirname)),
  seed,
  'admin:create': adminCreate,
  'admin:reset': adminReset,
};

async function main(argv: readonly string[]): Promise<number> {
  const [name, ...args] = argv;
  const command = name === undefined ? undefined : COMMANDS[name];
  if (command === undefined) {
    console.error(`Usage: node dist/db.js <${Object.keys(COMMANDS).join(' | ')}> [options]`);
    return 2;
  }
  return command(readSeedEnv(process.env, findApiRoot(import.meta.dirname)), args);
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    // The message only: a stack or a Prisma error object could hold the connection string.
    console.error('Failed:', error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  },
);
