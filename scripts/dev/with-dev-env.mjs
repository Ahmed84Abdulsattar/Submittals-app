#!/usr/bin/env node
// Runs one pnpm command with the development environment (shell > ./.env > safe dev defaults), so database tooling
// works without a .env file:  node scripts/dev/with-dev-env.mjs --filter @innovo/api db:seed
// Does not start the local database (use `pnpm db:local` or `pnpm dev`).
import { resolveDevEnv } from './dev-env.mjs';
import { runPnpm } from './processes.mjs';

const args = process.argv.slice(2);
try {
  runPnpm(args, resolveDevEnv(process.env).env, `pnpm ${args.join(' ')}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
