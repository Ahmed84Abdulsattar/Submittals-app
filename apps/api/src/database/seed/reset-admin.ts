import { createPrismaClient } from '../create-prisma-client';
import { resetAdminPassword } from './admin-reset';
import { readSeedEnv } from './seed-env';

/**
 * CLI `pnpm --filter @innovo/api db:reset-admin [email]`: resets a lost administrator password (ADR-0013 break-glass).
 * Without an e-mail it resets the first administrator. The new password is printed here once and stored nowhere.
 */
async function main(): Promise<void> {
  const env = readSeedEnv();
  const prisma = createPrismaClient(env.databaseUrl, { sessionRole: 'SYSTEM' });
  try {
    const result = await resetAdminPassword(prisma, process.argv[2]);
    if (!result.reset) {
      console.error(
        result.reason === 'NO_ADMIN'
          ? 'No administrator found. Run the seed first (pnpm db:seed) to create one.'
          : 'That user is not an administrator; only administrators can be reset here.',
      );
      process.exitCode = 1;
      return;
    }
    console.log('');
    console.log('Administrator password reset. Shown once, it is not stored anywhere:');
    console.log(`  e-mail:   ${result.email}`);
    console.log(`  password: ${result.password}`);
    console.log('All sessions of this account were signed out; the password must be changed at the next login.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Reset failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
