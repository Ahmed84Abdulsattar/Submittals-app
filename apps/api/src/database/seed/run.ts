import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createPrismaClient } from '../create-prisma-client';
import { ensureFirstAdmin } from './admin-seed';
import { parseReferenceLists } from './parse-reference-lists';
import { seedReferenceLists } from './reference-seed';
import { readSeedEnv } from './seed-env';

/**
 * Seed CLI (`pnpm db:seed`): the template's reference lists from docs/data/reference/*.csv and, once, the first admin
 * (ADR-0013: the generated password is printed here a single time). No project is created: projects come from the files.
 */
async function main(): Promise<void> {
  const env = readSeedEnv();
  const prisma = createPrismaClient(env.databaseUrl, { sessionRole: 'SYSTEM' });
  try {
    const [sd, ms, disciplines] = await Promise.all(
      ['sd-lists.csv', 'ms-lists.csv', 'disciplines.csv'].map((name) => readFile(resolve(env.referenceDataDir, name), 'utf8')),
    );
    const summary = await seedReferenceLists(prisma, parseReferenceLists(sd ?? '', ms ?? '', disciplines ?? ''));
    console.log(
      `Reference lists (unified-v1): ${summary.disciplines} disciplines (${summary.disciplineVariants} variants), ` +
        `${summary.groups} groups, ` +
        `${summary.categories} categories, ${summary.materialItems} material items, ${summary.statusCodes} status codes.`,
    );

    const admin = await ensureFirstAdmin(prisma, { email: env.adminEmail, name: env.adminName });
    if (!admin.created) {
      console.log(`Admin already exists (${admin.email}); nothing changed.`);
      return;
    }
    console.log('');
    console.log('First administrator created. Shown once, it is not stored anywhere:');
    console.log(`  e-mail:   ${admin.email}`);
    console.log(`  password: ${admin.password}`);
    console.log('The password must be changed at first login.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Seed failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
