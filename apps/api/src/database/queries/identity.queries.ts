import { Prisma } from '../generated/client';
import type { DbClient } from '../transaction-runner';

/**
 * Locks the rows of every active administrator until the surrounding transaction ends (`FOR UPDATE`), so two requests
 * cannot each disable "the other" admin at the same time (last-admin guard). Call it inside TransactionRunner.run.
 */
export async function lockActiveAdminIds(db: DbClient): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT id::text AS id FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' ORDER BY id FOR UPDATE`);
  return rows.map((row) => row.id);
}

export interface SessionLookupRow {
  readonly sessionId: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly lastSeenAt: Date;
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly role: 'ADMIN' | 'TECHNICAL_MANAGER' | 'ENGINEER' | 'VIEWER';
  readonly status: 'ACTIVE' | 'DISABLED';
  readonly mustChangePassword: boolean;
}

/**
 * The auth guard's lookup of a live (not revoked) session by the SHA-256 of its cookie token, with its user (ADR-0019 A1,
 * R2): a SECURITY DEFINER function, so a request that is not signed in yet (`AUTH`) needs no access to `sessions`.
 */
export async function findSessionByTokenHash(db: DbClient, tokenHash: string): Promise<SessionLookupRow | null> {
  const rows = await db.$queryRaw<SessionLookupRow[]>(Prisma.sql`
    SELECT session_id::text AS "sessionId", created_at AS "createdAt", expires_at AS "expiresAt", last_seen_at AS "lastSeenAt",
           user_id::text AS "userId", email, name, role, status, must_change_password AS "mustChangePassword"
    FROM app_session_by_token_hash(${tokenHash})`);
  return rows[0] ?? null;
}
