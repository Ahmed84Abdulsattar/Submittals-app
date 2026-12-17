import type {
  Correction,
  CorrectionFilters,
  CorrectionListQuery,
  CreateCorrection,
  ResolveCorrection,
  WithdrawCorrection,
} from '@innovo/contracts';
import {
  acceptExcel,
  applyCorrections,
  assertDatesInOrder,
  fieldValueOf,
  isInEffect,
  keepCorrection,
  validateCorrection,
  withdrawCorrection,
  type CorrectionUpdate,
} from '@innovo/domain';
import { userRef } from '../auth';
import type { HandlerContext } from '../context';
import { MockProblem, conflict, notFound } from '../problem';
import {
  toDomainCorrection,
  type StoredCorrection,
  type StoredRow,
  type StoredUser,
} from '../stored';
import { paginate } from './filters';

/** The correction as the API shows it; `row` says where it sits in the Excel (nothing once the row left the file). */
export function toContractCorrection(c: StoredCorrection, row: StoredRow | undefined): Correction {
  const place = row === undefined || row.removedAt !== null ? null : row;
  return {
    id: c.id,
    projectId: c.projectId,
    submittalId: c.submittalId,
    rowIdentity: { logType: c.logType, submittalRef: c.submittalRef, rev: c.rev },
    sheet: place?.sheet ?? null,
    rowNumber: place === null ? null : Math.max(1, place.data.sourceRow ?? 1),
    field: c.field,
    excelValue: c.excelValue,
    correctedValue: c.correctedValue,
    reason: c.reason,
    status: c.status,
    resolution: c.resolution,
    conflictExcelValue: c.conflictExcelValue,
    resolutionReason: c.resolutionReason,
    createdBy: c.createdBy,
    createdAt: c.createdAt,
    resolvedBy: c.resolvedBy,
    resolvedAt: c.resolvedAt,
  };
}

/** The kill switch (ALLOW_LOG_EDITS): with it off every correction write answers 403 LOG_EDITS_DISABLED. */
export async function assertCorrectionsEnabled(ctx: HandlerContext): Promise<void> {
  if (!(await ctx.allowLogEdits())) {
    throw new MockProblem(
      'LOG_EDITS_DISABLED',
      'Log corrections are switched off on this deployment.',
    );
  }
}

/** An earlier correction of the same field that a newer one takes over. */
const replacedBy = (c: StoredCorrection, user: StoredUser, nowIso: string): StoredCorrection => ({
  ...c,
  status: 'WITHDRAWN',
  resolvedBy: userRef(user),
  resolvedAt: nowIso,
  resolutionReason: 'Replaced by a newer correction.',
});

function newCorrection(
  at: { id: string; projectId: string; row: StoredRow; user: StoredUser; nowIso: string },
  checked: ReturnType<typeof validateCorrection>,
  reason: string,
): StoredCorrection {
  const { row } = at;
  return {
    id: at.id,
    projectId: at.projectId,
    submittalId: row.id,
    rowKey: row.rowKey,
    logType: row.data.logType,
    submittalRef: row.data.submittalRef,
    rev: row.data.rev,
    field: checked.field,
    excelValue: fieldValueOf(row.data, checked.field),
    correctedValue: checked.value,
    reason: reason.trim(),
    createdBy: userRef(at.user),
    createdAt: at.nowIso,
    status: 'ACTIVE',
    conflictExcelValue: null,
    resolution: null,
    resolutionReason: null,
    resolvedBy: null,
    resolvedAt: null,
  };
}

/** POST .../submittals/{id}/corrections: a field-level override on top of the Excel value (ADR-0012). */
export async function createCorrection(
  ctx: HandlerContext,
  user: StoredUser,
  projectId: string,
  row: StoredRow,
  input: CreateCorrection,
): Promise<Correction> {
  await assertCorrectionsEnabled(ctx);
  const checked = validateCorrection(row.data.logType, input.field, input.value, input.reason);
  const all = await ctx.db.all(projectId, 'corrections');
  const same = all.filter(
    (c) => c.rowKey === row.rowKey && c.field === checked.field && isInEffect(c),
  );
  if (same.some((c) => c.status === 'CONFLICT')) {
    throw conflict(`${checked.field} has an open correction conflict; resolve it first.`);
  }
  const effective = applyCorrections(row.data, row.rowKey, all.map(toDomainCorrection)).row;
  assertDatesInOrder(effective, checked.field, checked.value);
  const nowIso = ctx.nowIso();
  const replaced = same.map((c) => replacedBy(c, user, nowIso));
  const created = newCorrection(
    { id: ctx.newId(), projectId, row, user, nowIso },
    checked,
    input.reason,
  );
  const replacedIds = new Set(replaced.map((c) => c.id));
  await ctx.db.save(projectId, 'corrections', [
    ...all.filter((c) => !replacedIds.has(c.id)),
    ...replaced,
    created,
  ]);
  return toContractCorrection(created, row);
}

async function decide(
  ctx: HandlerContext,
  user: StoredUser,
  projectId: string,
  correctionId: string,
  rule: (c: ReturnType<typeof toDomainCorrection>) => CorrectionUpdate,
  note: string | null,
): Promise<Correction> {
  await assertCorrectionsEnabled(ctx);
  const all = await ctx.db.all(projectId, 'corrections');
  const stored = all.find((c) => c.id === correctionId);
  if (stored === undefined) throw notFound(`Correction "${correctionId}"`);
  const next = rule(toDomainCorrection(stored)).correction;
  const done = next.status === 'RESOLVED' || next.status === 'WITHDRAWN';
  const updated: StoredCorrection = {
    ...stored,
    status: next.status,
    excelValue: next.excelValue,
    conflictExcelValue: next.conflictExcelValue,
    resolution: next.resolution,
    resolutionReason: note,
    resolvedBy: done ? userRef(user) : stored.resolvedBy,
    resolvedAt: done ? ctx.nowIso() : stored.resolvedAt,
  };
  await ctx.db.save(
    projectId,
    'corrections',
    all.map((c) => (c.id === updated.id ? updated : c)),
  );
  const row = (await ctx.db.all(projectId, 'rows')).find((r) => r.id === updated.submittalId);
  return toContractCorrection(updated, row);
}

/** POST .../corrections/{id}/withdraw: the Excel value is used again. */
export const withdraw = (
  ctx: HandlerContext,
  user: StoredUser,
  projectId: string,
  id: string,
  input: WithdrawCorrection,
) => decide(ctx, user, projectId, id, withdrawCorrection, input.reason);

/** POST .../corrections/{id}/resolve: the Technical Manager decides a conflict. Keeping leaves the correction in effect. */
export const resolve = (
  ctx: HandlerContext,
  user: StoredUser,
  projectId: string,
  id: string,
  input: ResolveCorrection,
) =>
  decide(
    ctx,
    user,
    projectId,
    id,
    input.decision === 'KEEP_CORRECTION' ? keepCorrection : acceptExcel,
    input.reason ?? null,
  );

/** The stored corrections of the projects, with the rows they are on. */
export async function loadCorrections(ctx: HandlerContext, projectIds: readonly string[]): Promise<LoadedCorrections> {
  const all: StoredCorrection[] = [];
  const rows = new Map<string, StoredRow>();
  for (const id of projectIds) {
    all.push(...(await ctx.db.all(id, 'corrections')));
    for (const row of await ctx.db.all(id, 'rows')) rows.set(row.id, row);
  }
  return { all, rows };
}

export interface LoadedCorrections {
  readonly all: readonly StoredCorrection[];
  readonly rows: ReadonlyMap<string, StoredRow>;
}

/** Newest first, filters status / logType / field (the lists and the exports). */
export function matchingCorrections({ all, rows }: LoadedCorrections, query: CorrectionFilters): Correction[] {
  // Newest first; the clock can stand still (tests), so ties keep the reverse of the order they were stored in.
  return [...all]
    .reverse()
    .filter(
      (c) =>
        query.status === undefined || query.status.length === 0 || query.status.includes(c.status),
    )
    .filter((c) => query.logType === undefined || c.logType === query.logType)
    .filter((c) => query.field === undefined || c.field === query.field)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((c) => toContractCorrection(c, rows.get(c.submittalId)));
}

/** GET .../corrections: one page of the matches. */
export const listCorrections = (loaded: LoadedCorrections, query: CorrectionListQuery) =>
  paginate(matchingCorrections(loaded, query), query.page, query.pageSize);
