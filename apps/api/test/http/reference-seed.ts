import type { PrismaClient } from '../../src/database';

/** A template reference set with the 8 status codes and one of each list, as the seed would load. */
export async function seedReference(prisma: PrismaClient): Promise<string> {
  const template = await prisma.templateVersion.create({ data: { code: 'unified-v1', name: 'T' } });
  const set = await prisma.referenceSet.create({
    data: { templateVersionId: template.id, scopeKey: 'TEMPLATE' },
  });
  const codes: [string, 'APPROVED' | 'REJECTED' | 'OTHER' | 'UNDER_REVIEW' | 'NOT_SUBMITTED'][] = [
    ['A', 'APPROVED'], ['B', 'APPROVED'], ['C', 'REJECTED'], ['D', 'REJECTED'],
    ['E', 'OTHER'], ['TR', 'OTHER'], ['UR', 'UNDER_REVIEW'], ['NS', 'NOT_SUBMITTED'],
  ];
  await prisma.statusCode.createMany({
    data: codes.map(([code, category], seq) => ({ referenceSetId: set.id, code, description: code, category, seq })),
  });
  // Canonical disciplines (D48): STU with its old code STR as a variant, OT the fallback.
  const discipline = await prisma.discipline.create({ data: { referenceSetId: set.id, code: 'STU', name: 'Structural', seq: 0 } });
  await prisma.discipline.create({ data: { referenceSetId: set.id, code: 'OT', name: 'Others', seq: 1, isFallback: true } });
  await prisma.disciplineVariant.create({ data: { referenceSetId: set.id, disciplineId: discipline.id, code: 'STR' } });
  const group = await prisma.categoryGroup.create({ data: { referenceSetId: set.id, code: 'S', name: '1. Structure' } });
  const category = await prisma.category.create({
    data: { referenceSetId: set.id, seqCode: '1.04', name: '1.04 Concrete Works', groupId: group.id, defaultDisciplineId: discipline.id },
  });
  await prisma.materialItem.create({ data: { referenceSetId: set.id, name: 'Cement', categoryId: category.id } });
  return template.id;
}
