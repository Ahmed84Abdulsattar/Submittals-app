import type { LogType, Prisma, PrismaClient } from '../../src/database';

/** Small builders for database tests: only what the schema requires, everything else overridable. */
let counter = 0;
const next = (): number => (counter += 1);

export async function createTemplateVersion(prisma: PrismaClient): Promise<{ id: string }> {
  return prisma.templateVersion.create({ data: { code: `unified-v${next()}`, name: 'Test template' } });
}

export async function createProject(
  prisma: PrismaClient,
  overrides: Partial<Prisma.ProjectUncheckedCreateInput> = {},
): Promise<{ id: string; code: string }> {
  const n = next();
  return prisma.project.create({
    data: { code: `i${100 + n}`, name: `Project ${n}`, status: 'ACTIVE', ...overrides },
    select: { id: true, code: true },
  });
}

export async function createSourceFile(
  prisma: PrismaClient,
  projectId: string,
  logType: LogType,
): Promise<{ id: string }> {
  return prisma.sourceFile.create({
    data: {
      projectId,
      logType,
      origin: 'UPLOAD',
      path: `/uploads/${logType}.xlsx`,
      fileName: `${logType}.xlsx`,
      lastModifiedAt: new Date('2026-10-19T08:00:00Z'),
      status: 'ACTIVE',
    },
    select: { id: true },
  });
}

export interface RowInput {
  readonly ref: string;
  readonly rev?: number;
  readonly revisionState?: 'L' | 'S' | 'X';
  readonly status?: string | null;
  readonly subcontractor?: string | null;
  readonly dateSubmitted?: string | null;
  readonly dateReturned?: string | null;
  readonly overdueDays?: number | null;
  readonly overrides?: Prisma.InputJsonValue;
  readonly title?: string;
}

const asDate = (value: string | null | undefined): Date | null => (value ? new Date(`${value}T00:00:00Z`) : null);

export async function createRow(
  prisma: PrismaClient,
  base: { projectId: string; sourceFileId: string; logType: LogType },
  input: RowInput,
): Promise<{ id: string }> {
  const rev = input.rev ?? 0;
  return prisma.submittalRow.create({
    data: {
      ...base,
      sheet: `${base.logType} Log`,
      rowNumber: 10 + next(),
      rowKey: `${base.logType}|UNIFIED|${input.ref.toUpperCase()}|${rev}`,
      submittalRef: input.ref,
      rev,
      revisionState: input.revisionState ?? 'L',
      status: input.status ?? null,
      subcontractor: input.subcontractor ?? null,
      dateSubmitted: asDate(input.dateSubmitted),
      dateReturned: asDate(input.dateReturned),
      overdueDays: input.overdueDays ?? null,
      overrides: input.overrides ?? {},
      title: input.title ?? null,
    },
    select: { id: true },
  });
}
