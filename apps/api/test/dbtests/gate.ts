import type pg from 'pg';
import type { PrismaClient } from '../../src/database';
import { waitFor, waitingOn } from './locks';

/** Advisory lock key of the test gate. */
const GATE_KEY = 4242;

/**
 * Forces an interleaving of two transactions of the app (D63): a test trigger (created by the caller, calling
 * `dbt_gate()`) makes the first one wait on an advisory lock held by the test; the second one then runs until it is done
 * or waits on the first one's row or advisory locks; only then the gate opens. Test databases only (superuser connection).
 */
export class Gate {
  private constructor(
    private readonly prisma: PrismaClient,
    private readonly outside: pg.Client,
  ) {}

  static async install(prisma: PrismaClient, outside: pg.Client): Promise<Gate> {
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION dbt_gate() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM pg_advisory_xact_lock_shared(${GATE_KEY}); RETURN NEW; END $$`);
    return new Gate(prisma, outside);
  }

  async interleave<A, B>(createTrigger: string, first: () => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
    const table = /\bON\s+(\w+)/i.exec(createTrigger)?.[1] ?? '';
    await this.prisma.$executeRawUnsafe(createTrigger);
    await this.outside.query('SELECT pg_advisory_lock($1)', [GATE_KEY]);
    let secondDone = false;
    try {
      const a = first();
      await waitFor(async () => (await waitingOn(this.outside, 'advisory')) > 0, 'the first transaction at the gate');
      const b = second().finally(() => (secondDone = true));
      // The second one waits on a row lock of the first, or on an advisory lock it holds (the log lock of the C1/C2 fix):
      // the first is itself an advisory waiter (the gate), so a second advisory waiter is the second transaction.
      await waitFor(
        async () =>
          secondDone ||
          (await waitingOn(this.outside, 'transactionid')) + (await waitingOn(this.outside, 'tuple')) > 0 ||
          (await waitingOn(this.outside, 'advisory')) > 1,
        'the second transaction to finish or wait',
      );
      await this.outside.query('SELECT pg_advisory_unlock($1)', [GATE_KEY]);
      return await Promise.all([a, b]);
    } finally {
      await this.outside.query('SELECT pg_advisory_unlock_all()');
      await this.prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS dbt_gate ON ${table}`);
    }
  }
}
