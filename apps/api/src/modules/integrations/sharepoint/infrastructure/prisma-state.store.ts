import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database';
import type { IntegrationStateStore } from '../application/ports';

/**
 * `integration_state` (key, value, updated_at): Graph delta link and the encrypted delegated token, nothing of another
 * module (the upload notes of importing have their own table, ADR-0032). Shared by the API
 * (sign-in writes the token) and the worker (polling reads it), so it lives in the database, not in memory.
 */
@Injectable()
export class PrismaIntegrationStateStore implements IntegrationStateStore {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async get(key: string): Promise<string | null> {
    const rows = await this.prisma.client.$queryRaw<{ value: string }[]>`
      SELECT value FROM integration_state WHERE key = ${key}`;
    return rows[0]?.value ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    await this.prisma.client.$executeRaw`
      INSERT INTO integration_state (key, value, updated_at) VALUES (${key}, ${value}, now())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  }

  async delete(key: string): Promise<void> {
    await this.prisma.client.$executeRaw`DELETE FROM integration_state WHERE key = ${key}`;
  }
}
