/** Prisma's error code of a foreign key violation: something still points at the row (or the row pointed at is gone). */
const FOREIGN_KEY_VIOLATION = 'P2003';

const codeOf = (error: unknown): unknown =>
  typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;

/** True when the database refused a write because of a foreign key (Prisma P2003). */
export const isForeignKeyViolation = (error: unknown): boolean => codeOf(error) === FOREIGN_KEY_VIOLATION;
