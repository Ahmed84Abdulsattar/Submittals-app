import { randomInt } from 'node:crypto';
import { generateTemporaryPassword } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { SessionCookies } from '../../../common';
import { TransactionRunner } from '../../../database';
import type { PasswordGenerator, PasswordHasher, TokenIssuer, UnitOfWork } from '../application';

/** argon2id with the OWASP minimum profile (19 MiB, 2 passes, 1 lane), the same parameters as the admin seed CLI. */
const ARGON2 = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

@Injectable()
export class Argon2PasswordHasher implements PasswordHasher {
  private dummy: Promise<string> | undefined;

  hash(password: string): Promise<string> {
    return hash(password, ARGON2);
  }

  async verify(password: string, passwordHash: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false; // a malformed stored hash never matches
    }
  }

  /** Hash of a random password nobody knows: compared for unknown e-mails so the work does not reveal them. */
  dummyHash(): Promise<string> {
    this.dummy ??= hash(`unknown-${Math.random()}-${Date.now()}`, ARGON2);
    return this.dummy;
  }
}

/**
 * Cryptographically random (node:crypto), 20 characters (ADR-0013 asks for at least 16), without look-alike characters,
 * one of each character class: always meets the password rule (D61, contracts `generateTemporaryPassword`).
 */
@Injectable()
export class RandomPasswordGenerator implements PasswordGenerator {
  generate(email: string): string {
    return generateTemporaryPassword(randomInt, email);
  }
}

/** Session tokens come from the shared cookie helper so the guard and the login agree on the hash. */
@Injectable()
export class CookieTokenIssuer implements TokenIssuer {
  constructor(@Inject(SessionCookies) private readonly cookies: SessionCookies) {}

  newToken(): { token: string; tokenHash: string } {
    return this.cookies.newToken();
  }
}

@Injectable()
export class PrismaUnitOfWork implements UnitOfWork {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(() => work());
  }
}
