import { hash } from '@node-rs/argon2';

/**
 * The one definition of the stored password hash (ADR-0013): argon2id (the library default algorithm) with the OWASP
 * minimum profile, 19 MiB, 2 passes, 1 lane. Used by the API (identity) and the operations CLI (first admin, reset);
 * scripts/ops/backup-drill/lib/prepare.mjs repeats it in plain JavaScript and names this file.
 */
export const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

/** Only this hash is stored, never the password. */
export const hashPassword = (password: string): Promise<string> => hash(password, ARGON2_OPTIONS);
