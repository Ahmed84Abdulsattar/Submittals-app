import type { Prisma } from '../../src/database';
import type { TestDatabase } from '../db/test-database';

/** Old (pre-D48) code for a canonical one, as months closed before 23 Nov 2026 store them. */
const OLD_CODE: Record<string, string> = { STU: 'STR', CIVIL: 'CIV', BMU: 'FAC', INT: 'ID', VET: 'VT', OT: '?' };
const oldCode = (code: string): string => OLD_CODE[code] ?? code;
type Json = Prisma.InputJsonValue;

/** A copy of the closed month as another month, its discipline codes written the old way (inserts only: append-only). */
export async function oldCodeSnapshot(prisma: TestDatabase['prisma'], projectId: string, month: string): Promise<string> {
  const frozen = await prisma.monthSnapshot.findFirstOrThrow({ where: { projectId }, include: { rows: true } });
  const summary = frozen.kpis as { byDiscipline: { key: string; label: string }[] };
  const byDiscipline = summary.byDiscipline.map((b) => ({ ...b, key: oldCode(b.label).toLowerCase(), label: oldCode(b.label) }));
  const created = await prisma.monthSnapshot.create({
    data: {
      projectId, logType: frozen.logType, month, version: 1, trigger: 'CLOSE', closedBy: frozen.closedBy,
      reportDate: frozen.reportDate, rejectionTarget: frozen.rejectionTarget, reviewDaysRev0: frozen.reviewDaysRev0,
      reviewDaysResubmission: frozen.reviewDaysResubmission, kpis: { ...summary, byDiscipline } as Json,
      subcontractors: frozen.subcontractors as Json, monthlyProgress: frozen.monthlyProgress as Json,
    },
  });
  await prisma.monthSnapshotRow.createMany({
    data: frozen.rows.map((row) => {
      const code = row.discipline === null ? null : oldCode(row.discipline);
      const data = { ...(row.data as object), discipline: code } as Json;
      return { snapshotId: created.id, seq: row.seq, submittalRef: row.submittalRef, rev: row.rev, status: row.status, discipline: code, data };
    }),
  });
  return created.id;
}
