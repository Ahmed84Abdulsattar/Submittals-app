import type { Correction, CorrectionResolution, CorrectionStatus, FieldValue } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { Prisma, TransactionRunner, isUuid } from '../../../database';
import type {
  Correction as DbCorrection,
  SubmittalRow,
} from '../../../database/generated/client';
import type {
  CorrectionChange,
  CorrectionFilter,
  CorrectionRecord,
  CorrectionRepository,
  NewCorrection,
  UserRef,
} from '../application/ports';
import { userNames } from './user-names';

const OPEN: CorrectionStatus[] = ['ACTIVE', 'CONFLICT'];
const ROW_IDENTITY = { id: true, rowKey: true, logType: true, submittalRef: true, rev: true, sheet: true, rowNumber: true, removedAt: true } as const;
const OLDEST_FIRST: Prisma.CorrectionOrderByWithRelationInput[] = [{ createdAt: 'asc' }, { id: 'asc' }];

interface LoadArgs {
  readonly where: Prisma.CorrectionWhereInput;
  readonly orderBy: Prisma.CorrectionOrderByWithRelationInput[];
  readonly skip?: number;
  readonly take?: number;
}

type Loaded = DbCorrection & {
  submittal: Pick<SubmittalRow, 'rowKey' | 'logType' | 'submittalRef' | 'rev' | 'sheet' | 'rowNumber' | 'removedAt'>;
};

/** A stored JSON value as a field value: text and numbers as they are, anything else (null, JSON null) as blank. */
function fieldValue(value: Prisma.JsonValue | null): FieldValue {
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

/** A field value as a nullable JSON column: blank is SQL NULL. */
const jsonValue = (value: FieldValue): Prisma.InputJsonValue | typeof Prisma.DbNull =>
  value === null ? Prisma.DbNull : value;

function toDomain(row: Loaded): Correction {
  return {
    id: row.id,
    rowKey: row.submittal.rowKey,
    field: row.field as Correction['field'],
    excelValue: fieldValue(row.excelValue),
    correctedValue: fieldValue(row.correctedValue),
    reason: row.reason,
    correctedBy: row.createdBy,
    correctedAt: row.createdAt.toISOString(),
    status: row.status,
    conflictExcelValue: fieldValue(row.conflictExcelValue),
    resolution: row.resolution as CorrectionResolution | null,
  };
}

@Injectable()
export class PrismaCorrectionRepository implements CorrectionRepository {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async inEffect(projectId: string, rowKeys?: readonly string[]): Promise<CorrectionRecord[]> {
    if (rowKeys?.length === 0) return [];
    const where: Prisma.CorrectionWhereInput = {
      projectId,
      status: { in: OPEN },
      ...(rowKeys === undefined ? {} : { submittal: { rowKey: { in: [...rowKeys] } } }),
    };
    return this.records(await this.loaded({ where, orderBy: OLDEST_FIRST }));
  }

  async inEffectForRow(rowId: string): Promise<Correction[]> {
    return (await this.loaded({ where: { submittalId: rowId, status: { in: OPEN } }, orderBy: OLDEST_FIRST })).map(toDomain);
  }

  async inEffectForRows(rowIds: readonly string[]): Promise<Map<string, Correction[]>> {
    const ids = rowIds.filter(isUuid);
    const byProject = new Map<string, Correction[]>();
    if (ids.length === 0) return byProject;
    const rows = await this.loaded({ where: { submittalId: { in: ids }, status: { in: OPEN } }, orderBy: OLDEST_FIRST });
    for (const row of rows) byProject.set(row.projectId, [...(byProject.get(row.projectId) ?? []), toDomain(row)]); // few per page
    return byProject;
  }

  async allOfProjects(projectIds: readonly string[]): Promise<Map<string, Correction[]>> {
    const ids = projectIds.filter(isUuid);
    const byProject = new Map<string, Correction[]>(ids.map((id) => [id, []]));
    if (ids.length === 0) return byProject;
    const rows = await this.loaded({ where: { projectId: { in: ids } }, orderBy: OLDEST_FIRST });
    for (const row of rows) byProject.get(row.projectId)?.push(toDomain(row));
    return byProject;
  }

  async find(projectId: string, correctionId: string): Promise<CorrectionRecord | null> {
    if (!isUuid(correctionId)) return null;
    const rows = await this.loaded({ where: { id: correctionId, projectId }, orderBy: OLDEST_FIRST, take: 1 });
    return (await this.records(rows))[0] ?? null;
  }

  async list(
    projectIds: readonly string[],
    filter: CorrectionFilter,
    window?: { readonly skip: number; readonly take: number },
  ): Promise<{ items: CorrectionRecord[]; total: number }> {
    const ids = projectIds.filter(isUuid);
    if (ids.length === 0 || (filter.submittalId !== undefined && !isUuid(filter.submittalId))) return { items: [], total: 0 };
    const where: Prisma.CorrectionWhereInput = {
      projectId: { in: ids },
      ...(filter.submittalId === undefined ? {} : { submittalId: filter.submittalId }),
      ...(filter.status === undefined || filter.status.length === 0 ? {} : { status: { in: [...filter.status] } }),
      ...(filter.field === undefined ? {} : { field: filter.field }),
      ...(filter.logType === undefined ? {} : { submittal: { logType: filter.logType } }),
    };
    const db = this.tx.current();
    const [rows, total] = await Promise.all([
      this.loaded({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...(window && { skip: window.skip, take: window.take }) }),
      db.correction.count({ where }),
    ]);
    return { items: await this.records(rows), total };
  }

  async insert(input: NewCorrection): Promise<void> {
    const c = input.correction;
    await this.tx.current().correction.create({
      data: {
        id: c.id,
        projectId: input.projectId,
        submittalId: input.submittalId,
        field: c.field,
        excelValue: jsonValue(c.excelValue),
        correctedValue: jsonValue(c.correctedValue),
        reason: c.reason,
        status: c.status,
        createdAt: new Date(c.correctedAt),
        createdBy: c.correctedBy,
      },
    });
  }

  async save(change: CorrectionChange): Promise<void> {
    const c = change.correction;
    await this.tx.current().correction.update({
      where: { id: c.id },
      data: {
        status: c.status,
        resolution: c.resolution,
        excelValue: jsonValue(c.excelValue),
        conflictExcelValue: jsonValue(c.conflictExcelValue),
        resolutionReason: change.resolutionReason,
        ...(change.resolvedAt === null ? {} : { resolvedAt: new Date(change.resolvedAt) }),
        ...(change.resolvedById === null ? {} : { resolvedBy: change.resolvedById }),
      },
    });
  }

  /**
   * The corrections with the identity of their row, in two reads; no second read when none matched (D68: an
   * `include` sent `submittal_rows WHERE id IN (NULL)` for an empty result, a 160 ms parallel seq scan).
   */
  private async loaded(args: LoadArgs): Promise<Loaded[]> {
    const db = this.tx.current();
    const rows = await db.correction.findMany({ ...args, orderBy: [...args.orderBy] });
    if (rows.length === 0) return [];
    const ids = [...new Set(rows.map((r) => r.submittalId))];
    const submittals = await db.submittalRow.findMany({ where: { id: { in: ids } }, select: ROW_IDENTITY });
    const byId = new Map(submittals.map((r) => [r.id, r] as const));
    return rows.flatMap((row): Loaded[] => {
      const submittal = byId.get(row.submittalId);
      return submittal === undefined ? [] : [{ ...row, submittal }];
    });
  }

  /** Joins the people (users live in `identity`; only id and name are read). */
  private async records(rows: readonly Loaded[]): Promise<CorrectionRecord[]> {
    if (rows.length === 0) return [];
    const ids = rows.flatMap((r) => (r.resolvedBy === null ? [r.createdBy] : [r.createdBy, r.resolvedBy]));
    const names = await userNames(this.tx.current(), ids);
    const ref = (id: string): UserRef => ({ id, name: names.get(id) ?? 'Unknown user' });
    return rows.map((row) => ({
      correction: toDomain(row),
      projectId: row.projectId,
      submittalId: row.submittalId,
      identity: { logType: row.submittal.logType, submittalRef: row.submittal.submittalRef, rev: row.submittal.rev },
      sheet: row.submittal.removedAt === null ? row.submittal.sheet : null,
      rowNumber: row.submittal.removedAt === null ? row.submittal.rowNumber : null,
      createdBy: ref(row.createdBy),
      resolutionReason: row.resolutionReason,
      resolvedBy: row.resolvedBy === null ? null : ref(row.resolvedBy),
      resolvedAt: row.resolvedAt === null ? null : row.resolvedAt.toISOString(),
    }));
  }
}
