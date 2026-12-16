import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countOf, inTransaction, seedRlsWorld, type Ctx, type Query, type RlsWorld } from './rls-world';
import { startTestDatabase, type TestDatabase } from './test-database';

const INSERT = `INSERT INTO subcontractor_aliases (from_key, from_name, to_key, to_name, reason, created_by)
  VALUES ($1, $1, $2, $2, 'same firm', $3)`;
const COUNT = 'SELECT count(*)::int AS n FROM subcontractor_aliases';

/** Row-level security (ADR-0019) of the merged subcontractor names: everyone's figures read them, admins write them. */
describe('row-level security of merged subcontractor names', () => {
  let db: TestDatabase;
  let app: pg.Client;
  let ids: RlsWorld;

  beforeAll(async () => {
    db = await startTestDatabase();
    app = new pg.Client({ connectionString: db.url });
    await app.connect();
  }, 180_000);
  afterAll(async () => {
    await app?.end();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    ids = await seedRlsWorld(db);
    await db.prisma.subcontractorAlias.create({
      data: { fromKey: 'gulfstl', fromName: 'Gulf Stl', toKey: 'gulfsteel', toName: 'Gulf Steel', reason: 'same firm', createdBy: ids.admin },
    });
  });

  const as = <T>(ctx: Ctx, work: (q: Query) => Promise<T>): Promise<T> => inTransaction(app, ctx, work);
  const refused = { code: '42501' };

  it('returns nothing without a context (fail closed)', async () => {
    await as({}, async (q) => expect(await countOf(q, COUNT)).toBe(0));
  });

  it('every signed-in user reads them and only an admin adds or removes one', async () => {
    const engineer = { userId: ids.userA, role: 'ENGINEER' } as const;
    await as(engineer, async (q) => {
      expect(await countOf(q, COUNT)).toBe(1);
      expect((await q('DELETE FROM subcontractor_aliases')).rowCount).toBe(0);
    });
    await as(engineer, async (q) => {
      await expect(q(INSERT, ['delta', 'omega', ids.userA])).rejects.toMatchObject(refused);
    });
    await as({ userId: ids.admin, role: 'ADMIN' }, async (q) => {
      expect((await q(INSERT, ['delta', 'omega', ids.admin])).rowCount).toBe(1);
      expect((await q('DELETE FROM subcontractor_aliases')).rowCount).toBe(2);
    });
  });

  it('nobody changes one in place: it is undone and made again', async () => {
    await as({ userId: ids.admin, role: 'ADMIN' }, async (q) => {
      await expect(q(`UPDATE subcontractor_aliases SET to_key = 'x'`)).rejects.toMatchObject(refused);
    });
  });
});
