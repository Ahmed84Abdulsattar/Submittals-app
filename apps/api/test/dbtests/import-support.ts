import { UNIFIED_MS_V1 } from '@innovo/importer';
import { buildUnifiedWorkbook, msSampleRows, type FixtureRow } from '@innovo/importer/fixtures';
import type { PrismaClient } from '../../src/database';
import type { UploadClient } from '../importing/uploads';

/** Helpers shared by the D63 database tests that go through the real import path (HTTP upload -> commit). */

/** The seeded template version (status codes) every admin-created project is attached to. */
export async function seedTemplate(prisma: PrismaClient): Promise<void> {
  const template = await prisma.templateVersion.create({ data: { code: 'unified-v1', name: 'T' } });
  const set = await prisma.referenceSet.create({ data: { templateVersionId: template.id, scopeKey: 'TEMPLATE' } });
  const codes = [['A', 'APPROVED'], ['B', 'APPROVED'], ['C', 'REJECTED'], ['D', 'REJECTED'], ['E', 'OTHER'], ['TR', 'OTHER'], ['UR', 'UNDER_REVIEW'], ['NS', 'NOT_SUBMITTED']] as const;
  await prisma.statusCode.createMany({ data: codes.map(([code, category], seq) => ({ referenceSetId: set.id, code, description: code, category, seq })) });
}

export const msWorkbook = (code: string, rows: readonly FixtureRow[]): Uint8Array =>
  buildUnifiedWorkbook({
    profile: UNIFIED_MS_V1,
    header: { name: `Tower ${code}`, code, client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 14 },
    rows,
  });

const refOf = (row: FixtureRow): string => String(row.fields.submittalRef ?? '');
const revOf = (row: FixtureRow): number => Number(row.fields.rev ?? 0);

/**
 * The sample's second version: one Ref. dropped (soft removal), the top revision of another dropped (its previous revision
 * must become L again), a new top revision added, and the latest revision of a third terminated (TR -> X).
 */
export function secondVersionRows(): FixtureRow[] {
  const rows = msSampleRows();
  const dropped = rows.filter((r) => refOf(r) !== 'iXXX-MS-GEN-0002' && !(refOf(r) === 'iXXX-MS-STR-0007' && revOf(r) === 2));
  const top = rows.find((r) => refOf(r) === 'iXXX-MS-STR-0013' && revOf(r) === 2);
  const terminated = dropped.map((r) =>
    refOf(r) === 'iXXX-MS-STR-0010' && revOf(r) === 1 ? { ...r, fields: { ...r.fields, consultantCode: 'TR' } } : r);
  if (top === undefined) throw new TypeError('sample changed: STR-0013 rev 2 missing');
  return [...terminated, { ...top, fields: { ...top.fields, rev: 3, consultantCode: null, dateReturned: null, overdueDays: null } }];
}

/** analyse -> commit, as the Import screen does; returns the commit reply body. */
export async function importFile(admin: UploadClient, code: string, bytes: Uint8Array, name = `${code}.xlsx`): Promise<Record<string, unknown>> {
  const analysed = await admin.upload('/imports/analyse', bytes, {}, name);
  if (analysed.status !== 200) throw new TypeError(`analyse ${analysed.status}: ${JSON.stringify(analysed.body)}`);
  const commit = await admin.send('post', `/imports/${String(analysed.body['uploadId'])}/commit`, { logType: 'MS', projectCode: code, projectName: `Tower ${code}` });
  if (commit.status !== 202) throw new TypeError(`commit ${commit.status}: ${JSON.stringify(commit.body)}`);
  return commit.body;
}

/**
 * The L/S/X rule of packages/domain (revisionStatesOf) restated in SQL over the live rows (not removed, not retired) with
 * the effective consultant code: TR -> X; a higher Rev. of the same Ref. (trimmed, spaces collapsed, upper-case) -> S;
 * else L. Returns the rows whose stored revision_state disagrees. Usable as a production data-quality check.
 */
export const REVISION_RULE_VIOLATIONS = `
WITH live AS (
  SELECT id, project_id, log_type, submittal_ref, rev, revision_state,
         upper(regexp_replace(btrim(submittal_ref), '\\s+', ' ', 'g')) AS ref_key,
         CASE WHEN overrides ? 'consultantCode' THEN overrides->>'consultantCode' ELSE consultant_code END AS code
  FROM submittal_rows WHERE removed_at IS NULL AND retired_at IS NULL
), top AS (SELECT project_id, log_type, ref_key, max(rev) AS highest FROM live GROUP BY 1, 2, 3)
SELECT l.submittal_ref AS ref, l.rev, l.revision_state::text AS stored,
       CASE WHEN l.code = 'TR' THEN 'X' WHEN l.rev < t.highest THEN 'S' ELSE 'L' END AS expected
FROM live l JOIN top t USING (project_id, log_type, ref_key)
WHERE l.revision_state::text <> CASE WHEN l.code = 'TR' THEN 'X' WHEN l.rev < t.highest THEN 'S' ELSE 'L' END
ORDER BY 1, 2`;
