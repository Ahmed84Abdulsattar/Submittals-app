import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type { SignInHistory } from '../application';

/** Runs in the worker (SYSTEM): nobody signed in may delete these rows (ADR-0019). */
@Injectable()
export class PrismaSignInHistory implements SignInHistory {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  async deleteSessionsEndedBefore(before: Date): Promise<number> {
    const ended = { OR: [{ expiresAt: { lt: before } }, { revokedAt: { lt: before } }] };
    return (await this.runner.current().session.deleteMany({ where: ended })).count;
  }

  async deleteAttemptsBefore(before: Date): Promise<number> {
    return (await this.runner.current().loginAttempt.deleteMany({ where: { attemptedAt: { lt: before } } })).count;
  }
}
