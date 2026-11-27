import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ActorChangedInTransactionError,
  PrismaService,
  TransactionRunner,
  createPrismaClient,
  createScopedClient,
  type PrismaClient,
} from '../../src/database';
import { actorContext } from '../../src/platform/actor-context';
import { createProject, createRow, createSourceFile } from './factories';
import { startTestDatabase, type TestDatabase } from './test-database';

/**
 * ADR-0019 runtime piece: the scoped Prisma client and TransactionRunner set app.user_id / app.user_role from the
 * ambient actor, on the restricted connection. Also measures the per-operation overhead (printed, see docs/data/database.md).
 */
describe('actor context -> PostgreSQL settings (restricted app role)', () => {
  let db: TestDatabase;
  let base: PrismaClient;
  let client: PrismaClient;
  let runner: TransactionRunner;
  let p1: string;
  let p2: string;
  let rowOfP2: string;
  let userA: { userId: string; role: 'ENGINEER' };

  beforeAll(async () => {
    db = await startTestDatabase();
    base = createPrismaClient(db.url);
    client = createScopedClient(base, () => actorContext.current());
    const prisma = Object.assign(Object.create(PrismaService.prototype) as PrismaService, { base, client });
    runner = new TransactionRunner(prisma);
    const a = await db.prisma.user.create({ data: { email: 'a@innovogroup.com', name: 'A', role: 'ENGINEER', passwordHash: 'x' } });
    userA = { userId: a.id, role: 'ENGINEER' };
    p1 = (await createProject(db.prisma)).id;
    p2 = (await createProject(db.prisma)).id;
    await db.prisma.projectMember.create({ data: { projectId: p1, userId: a.id } });
    for (const projectId of [p1, p2]) {
      const file = await createSourceFile(db.prisma, projectId, 'SD');
      const row = await createRow(db.prisma, { projectId, sourceFileId: file.id, logType: 'SD' }, { ref: `R-${projectId.slice(0, 4)}` });
      if (projectId === p2) rowOfP2 = row.id;
    }
  }, 180_000);
  afterAll(async () => {
    await base?.$disconnect();
    await db?.stop();
  });

  const asUserA = <T>(work: () => Promise<T>): Promise<T> =>
    // Await inside the flow: a Prisma query is lazy and reads the actor when it is awaited.
    actorContext.runRequest(async () => {
      actorContext.bindUser(userA.userId, userA.role);
      return await work();
    });
  const asSystem = <T>(work: () => Promise<T>): Promise<T> => actorContext.runAsSystem(async () => await work());

  it('scopes standalone operations and raw SQL to the actor', async () => {
    const seen = await asUserA(() => client.submittalRow.findMany({ select: { projectId: true } }));
    expect(seen.map((r) => r.projectId)).toEqual([p1]);
    const raw = await asUserA(() => client.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM submittal_rows`);
    expect(raw[0]?.n).toBe(1);
    expect(await client.submittalRow.count()).toBe(0); // no actor: fail closed
    expect(await asSystem(() => client.submittalRow.count())).toBe(2);
  });

  it('keeps concurrent findUnique calls of different actors apart (Prisma batches them outside transactions)', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, n) =>
        n % 2 === 0
          ? asUserA(() => client.submittalRow.findUnique({ where: { id: rowOfP2 }, select: { id: true } }))
          : asSystem(() => client.submittalRow.findUnique({ where: { id: rowOfP2 }, select: { id: true } })),
      ),
    );
    results.forEach((found, n) => expect(found === null, `call ${n}`).toBe(n % 2 === 0));
  });

  it('starts every transaction with the actor and refuses an actor change inside it', async () => {
    const inTx = await asUserA(() =>
      runner.run(async (tx) => {
        const rows = await tx.submittalRow.findMany({ select: { projectId: true } });
        const viaCurrent = await runner.current().submittalRow.count();
        return { rows: rows.length, viaCurrent };
      }),
    );
    expect(inTx).toEqual({ rows: 1, viaCurrent: 1 });
    await expect(
      asUserA(() => runner.run(() => actorContext.runAsSystem(() => runner.run(async () => 0)))),
    ).rejects.toBeInstanceOf(ActorChangedInTransactionError);
    expect(await asSystem(() => runner.run((tx) => tx.submittalRow.count()))).toBe(2);
  });

  it('measures the per-operation overhead of the settings', async () => {
    const bareClient = createPrismaClient(db.url);
    const N = 300;
    const time = async (work: () => Promise<unknown>): Promise<number> => {
      for (let i = 0; i < 20; i += 1) await work();
      const start = performance.now();
      for (let i = 0; i < N; i += 1) await work();
      return (performance.now() - start) / N;
    };
    // Same restricted login; `bareClient` sends the bare query (it sees no rows, the cost of the statement is what counts).
    const bare = await time(() => bareClient.project.findFirst({ where: { id: p1 }, select: { id: true } }));
    const scoped = await asUserA(() => time(() => client.project.findFirst({ where: { id: p1 }, select: { id: true } })));
    const txBare = await time(() => bareClient.$transaction(async (tx) => tx.project.findFirst({ where: { id: p1 } })));
    const txScoped = await asUserA(() => time(() => runner.run(async (tx) => tx.project.findFirst({ where: { id: p1 } }))));
    console.info(
      `[ADR-0019 overhead] standalone op: bare ${bare.toFixed(3)} ms, scoped ${scoped.toFixed(3)} ms (+${(scoped - bare).toFixed(3)}); ` +
        `transaction: bare ${txBare.toFixed(3)} ms, scoped ${txScoped.toFixed(3)} ms (+${(txScoped - txBare).toFixed(3)})`,
    );
    await bareClient.$disconnect();
    expect(scoped).toBeGreaterThan(0);
  });
});
