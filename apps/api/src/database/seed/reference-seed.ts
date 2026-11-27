import type { Prisma, PrismaClient, StatusGroup } from '../generated/client';
import type { ParsedReferenceLists } from './parse-reference-lists';

export const TEMPLATE_VERSION_CODE = 'unified-v1';
export const TEMPLATE_SCOPE_KEY = 'TEMPLATE';

/**
 * KPI bucket and "in status distribution chart" flag of the template's status codes (docs/05 section 5: A+B approved,
 * C+D revise / rejected, UR, NS; the chart shows A, B, C, UR, NS). The CSV carries code, description and next action only;
 * this is template-version data, stored per reference set, never read by the rules (they read the project's rows).
 */
const STATUS_KPI: Readonly<Record<string, { category: StatusGroup; inDistribution: boolean }>> = {
  A: { category: 'APPROVED', inDistribution: true },
  B: { category: 'APPROVED', inDistribution: true },
  C: { category: 'REJECTED', inDistribution: true },
  D: { category: 'REJECTED', inDistribution: false },
  E: { category: 'OTHER', inDistribution: false },
  TR: { category: 'OTHER', inDistribution: false },
  UR: { category: 'UNDER_REVIEW', inDistribution: true },
  NS: { category: 'NOT_SUBMITTED', inDistribution: true },
};

export interface ReferenceSeedSummary {
  readonly templateVersionId: string;
  readonly referenceSetId: string;
  readonly disciplines: number;
  readonly disciplineVariants: number;
  readonly groups: number;
  readonly categories: number;
  readonly materialItems: number;
  readonly statusCodes: number;
}

type Tx = Prisma.TransactionClient;
type Ids = Map<string, string>;

/**
 * Idempotent: re-running updates names and order, never duplicates. Locations are project data and are not seeded.
 * Disciplines come from disciplines.csv; a template-set discipline it no longer lists is kept, never deleted.
 */
export async function seedReferenceLists(
  prisma: PrismaClient,
  lists: ParsedReferenceLists,
): Promise<ReferenceSeedSummary> {
  return prisma.$transaction(
    async (tx) => {
      const template = await tx.templateVersion.upsert({
        where: { code: TEMPLATE_VERSION_CODE },
        create: { code: TEMPLATE_VERSION_CODE, name: 'Unified submittal logs, template v1' },
        update: {},
      });
      const set = await tx.referenceSet.upsert({
        where: { templateVersionId_scopeKey: { templateVersionId: template.id, scopeKey: TEMPLATE_SCOPE_KEY } },
        create: { templateVersionId: template.id, scopeKey: TEMPLATE_SCOPE_KEY },
        update: {},
      });
      const disciplineIds = await seedDisciplines(tx, set.id, lists);
      const groupIds = await seedGroups(tx, set.id, lists);
      const categoryIds = await seedCategories(tx, set.id, lists, groupIds, disciplineIds);
      await seedMaterialItems(tx, set.id, lists, categoryIds);
      await seedStatusCodes(tx, set.id, lists);
      return {
        templateVersionId: template.id,
        referenceSetId: set.id,
        disciplines: lists.disciplines.length,
        disciplineVariants: lists.disciplines.reduce((sum, d) => sum + d.variants.length, 0),
        groups: lists.groups.length,
        categories: lists.categories.length,
        materialItems: lists.materialItems.length,
        statusCodes: lists.statusCodes.length,
      };
    },
    { timeout: 60_000 },
  );
}

/** The canonical disciplines (D48, ADR-0017): codes, names, order, the one fallback, then their variants. */
async function seedDisciplines(tx: Tx, referenceSetId: string, lists: ParsedReferenceLists): Promise<Ids> {
  await removeStaleVariants(tx, referenceSetId, lists);
  const fallbackCode = lists.disciplines.find((d) => d.fallback)?.code;
  await tx.discipline.updateMany({
    where: { referenceSetId, isFallback: true, NOT: { code: fallbackCode } },
    data: { isFallback: false },
  });
  const ids: Ids = new Map();
  for (const [seq, d] of lists.disciplines.entries()) {
    const data = { name: d.name, seq, isFallback: d.fallback };
    const row = await tx.discipline.upsert({
      where: { referenceSetId_code: { referenceSetId, code: d.code } },
      create: { referenceSetId, code: d.code, ...data },
      update: data,
    });
    ids.set(d.code, row.id);
  }
  await tx.disciplineVariant.createMany({
    data: lists.disciplines.flatMap((d) =>
      d.variants.map((code) => ({ referenceSetId, disciplineId: must(ids.get(d.code), `discipline ${d.code}`), code })),
    ),
    skipDuplicates: true,
  });
  return ids;
}

/** Variants the CSV no longer lists for their discipline (removed, or moved to another discipline). */
async function removeStaleVariants(tx: Tx, referenceSetId: string, lists: ParsedReferenceLists): Promise<void> {
  const wanted = new Set(lists.disciplines.flatMap((d) => d.variants.map((v) => `${d.code}|${v.toUpperCase()}`)));
  const existing = await tx.disciplineVariant.findMany({
    where: { referenceSetId },
    select: { id: true, codeKey: true, discipline: { select: { code: true } } },
  });
  const stale = existing.filter((v) => !wanted.has(`${v.discipline.code}|${v.codeKey}`)).map((v) => v.id);
  if (stale.length > 0) await tx.disciplineVariant.deleteMany({ where: { id: { in: stale } } });
}

async function seedGroups(tx: Tx, referenceSetId: string, lists: ParsedReferenceLists): Promise<Ids> {
  const ids: Ids = new Map();
  for (const [seq, g] of lists.groups.entries()) {
    const row = await tx.categoryGroup.upsert({
      where: { referenceSetId_name: { referenceSetId, name: g.name } },
      create: { referenceSetId, code: g.code, name: g.name, seq },
      update: { code: g.code, seq },
    });
    ids.set(g.name, row.id);
  }
  return ids;
}

async function seedCategories(
  tx: Tx,
  referenceSetId: string,
  lists: ParsedReferenceLists,
  groupIds: Ids,
  disciplineIds: Ids,
): Promise<Ids> {
  const ids: Ids = new Map();
  for (const [seq, c] of lists.categories.entries()) {
    const groupId = must(groupIds.get(c.groupName), `group ${c.groupName}`);
    const defaultDisciplineId = disciplineIds.get(c.defaultDiscipline) ?? null;
    const row = await tx.category.upsert({
      where: { referenceSetId_name: { referenceSetId, name: c.name } },
      create: { referenceSetId, seqCode: c.seqCode, name: c.name, groupId, defaultDisciplineId, seq },
      update: { seqCode: c.seqCode, groupId, defaultDisciplineId, seq },
    });
    ids.set(c.name, row.id);
  }
  return ids;
}

async function seedMaterialItems(
  tx: Tx,
  referenceSetId: string,
  lists: ParsedReferenceLists,
  categoryIds: Ids,
): Promise<void> {
  for (const [seq, m] of lists.materialItems.entries()) {
    const categoryId = must(categoryIds.get(m.category), `category ${m.category}`);
    await tx.materialItem.upsert({
      where: { referenceSetId_name: { referenceSetId, name: m.name } },
      create: { referenceSetId, name: m.name, categoryId, seq },
      update: { categoryId, seq },
    });
  }
}

async function seedStatusCodes(tx: Tx, referenceSetId: string, lists: ParsedReferenceLists): Promise<void> {
  for (const [seq, s] of lists.statusCodes.entries()) {
    const kpi = must(STATUS_KPI[s.code], `KPI bucket for status code ${s.code}`);
    const data = { description: s.description, nextAction: s.nextAction, ...kpi, seq };
    await tx.statusCode.upsert({
      where: { referenceSetId_code: { referenceSetId, code: s.code } },
      create: { referenceSetId, code: s.code, ...data },
      update: data,
    });
  }
}

function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Seed data is inconsistent: missing ${what}`);
  return value;
}
