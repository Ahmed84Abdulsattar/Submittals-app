import { Inject, Injectable } from '@nestjs/common';
import { Prisma, TransactionRunner, lockActiveAdminIds, type DbClient, isUuid } from '../../../database';
import { EmailTakenError, isAdminRole, type Account, type AccountPatch, type LockState } from '../domain';
import type { NewAccount, UserRepository, UserView } from '../application';

type UserRow = Prisma.UserGetPayload<object>;

const toAccount = (row: UserRow): Account => ({
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  status: row.status,
  passwordHash: row.passwordHash,
  mustChangePassword: row.mustChangePassword,
  lock: { failedCount: row.failedLoginCount, lockedUntil: row.lockedUntil },
});

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/** Accounts in PostgreSQL. Queries through the ambient transaction when a use case runs inside one. */
@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  async findByEmail(email: string): Promise<Account | null> {
    const row = await this.db.user.findUnique({ where: { email } });
    return row === null ? null : toAccount(row);
  }

  async findById(id: string): Promise<Account | null> {
    if (!isUuid(id)) return null;
    const row = await this.db.user.findUnique({ where: { id } });
    return row === null ? null : toAccount(row);
  }

  async list(): Promise<UserView[]> {
    const [rows, links, projects] = await Promise.all([
      this.db.user.findMany({ orderBy: { email: 'asc' } }),
      this.db.projectMember.findMany({ select: { userId: true, projectId: true } }),
      this.db.project.findMany({ select: { id: true }, orderBy: { code: 'asc' } }),
    ]);
    const all = projects.map((p) => p.id);
    return rows.map((row) =>
      toView(
        row,
        isAdminRole(row.role) ? all : links.filter((l) => l.userId === row.id).map((l) => l.projectId),
      ),
    );
  }

  async viewOf(id: string): Promise<UserView | null> {
    if (!isUuid(id)) return null;
    const row = await this.db.user.findUnique({ where: { id } });
    if (row === null) return null;
    const projects =
      isAdminRole(row.role)
        ? await this.db.project.findMany({ select: { id: true }, orderBy: { code: 'asc' } })
        : (await this.db.projectMember.findMany({ where: { userId: id }, select: { projectId: true } })).map(
            (m) => ({ id: m.projectId }),
          );
    return toView(row, projects.map((p) => p.id));
  }

  async create(account: NewAccount): Promise<string> {
    try {
      const row = await this.db.user.create({
        data: {
          email: account.email,
          name: account.name,
          role: account.role,
          passwordHash: account.passwordHash,
          mustChangePassword: true,
          createdBy: account.createdBy,
        },
        select: { id: true },
      });
      return row.id;
    } catch (error) {
      if (isUniqueViolation(error)) throw new EmailTakenError();
      throw error;
    }
  }

  async update(id: string, patch: AccountPatch): Promise<void> {
    await this.db.user.update({
      where: { id },
      data: {
        ...(patch.name === undefined ? {} : { name: patch.name }),
        ...(patch.role === undefined ? {} : { role: patch.role }),
        ...(patch.status === undefined ? {} : { status: patch.status }),
      },
    });
  }

  async setPassword(
    id: string,
    passwordHash: string,
    mustChangePassword: boolean,
    at: Date,
  ): Promise<void> {
    await this.db.user.update({
      where: { id },
      data: {
        passwordHash,
        mustChangePassword,
        passwordChangedAt: at,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
  }

  async lockForSignIn(id: string, email: string): Promise<Account | null> {
    if (!isUuid(id)) return null;
    // Parallel sign-ins of one address take turns, also for an address without an account (whose row lock locks
    // nothing): otherwise more than five parallel wrong passwords would answer 401 for an unknown address only.
    // $executeRaw: the function returns void, which a query cannot read back.
    await this.db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('signin:' || lower(${email}), 0))`;
    const locked = await this.db.$queryRaw<{ id: string }[]>`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
    // A missing account still reads its row, so a known and an unknown address take the same time (no enumeration).
    const account = await this.findById(id);
    return locked.length === 0 ? null : account;
  }

  /** updateMany: the sign-in of an unknown address saves to an id no account has, which must change nothing. */
  async saveLock(id: string, lock: LockState): Promise<void> {
    await this.db.user.updateMany({
      where: { id },
      data: { failedLoginCount: lock.failedCount, lockedUntil: lock.lockedUntil },
    });
  }

  async recordLogin(id: string, at: Date): Promise<void> {
    await this.db.user.update({ where: { id }, data: { lastLoginAt: at } });
  }

  lockActiveAdmins(): Promise<readonly string[]> {
    return lockActiveAdminIds(this.db);
  }
}

function toView(row: UserRow, projectIds: string[]): UserView {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    status: row.status,
    mustChangePassword: row.mustChangePassword,
    projectIds,
  };
}
