import { Inject, Injectable } from '@nestjs/common';
import type { SessionRecord, SessionStore } from '../../../common';
import { TransactionRunner, findSessionByTokenHash, type DbClient } from '../../../database';
import type { NewSession, SessionRepository } from '../application';

/**
 * Server-side sessions in PostgreSQL. Implements the shared `SESSION_STORE` port (what the global auth guard reads on
 * every request) and the identity `SessionRepository` (what login, logout and password changes write). Only the
 * SHA-256 hash of the cookie token is stored. A revoked session is never found.
 */
@Injectable()
export class PrismaSessionRepository implements SessionStore, SessionRepository {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  async findByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    // ADR-0019 A1: a SECURITY DEFINER lookup; the request is not signed in yet and may not read `sessions` itself.
    const row = await findSessionByTokenHash(this.db, tokenHash);
    if (row === null) return null;
    return {
      id: row.sessionId,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
      lastSeenAt: row.lastSeenAt,
      user: {
        id: row.userId,
        email: row.email,
        name: row.name,
        role: row.role,
        status: row.status,
        mustChangePassword: row.mustChangePassword,
      },
    };
  }

  async extend(sessionId: string, expiresAt: Date, seenAt: Date): Promise<void> {
    await this.db.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { expiresAt, lastSeenAt: seenAt },
    });
  }

  async create(session: NewSession): Promise<void> {
    await this.db.session.create({
      data: {
        userId: session.userId,
        tokenHash: session.tokenHash,
        expiresAt: session.expiresAt,
        ip: session.ip,
        userAgent: session.userAgent,
      },
    });
  }

  async revoke(sessionId: string, at: Date): Promise<void> {
    await this.db.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: at },
    });
  }

  async revokeAllOfUser(userId: string, at: Date, exceptSessionId?: string): Promise<void> {
    await this.db.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId === undefined ? {} : { id: { not: exceptSessionId } }),
      },
      data: { revokedAt: at },
    });
  }
}
