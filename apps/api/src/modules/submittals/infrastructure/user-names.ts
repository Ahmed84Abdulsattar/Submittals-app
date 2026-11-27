import type { DbClient } from '../../../database';

/** Display names of users by id (a plain id + name read; `identity` owns the users table). */
export async function userNames(db: DbClient, ids: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const users = await db.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
  return new Map(users.map((u) => [u.id, u.name]));
}
