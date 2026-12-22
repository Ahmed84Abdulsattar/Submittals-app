import type { PrismaClient } from '../../src/database';

/** The eight status codes of the unified template (docs/05 section 4) and the category each one counts in. */
export const TEMPLATE_STATUS_CODES = [
  ['A', 'APPROVED'],
  ['B', 'APPROVED'],
  ['C', 'REJECTED'],
  ['D', 'REJECTED'],
  ['E', 'OTHER'],
  ['TR', 'OTHER'],
  ['UR', 'UNDER_REVIEW'],
  ['NS', 'NOT_SUBMITTED'],
] as const;

/** Seeds the template version `unified-v1` with its status codes; returns its id (projects are attached to it). */
export async function seedTemplate(prisma: PrismaClient): Promise<string> {
  const template = await prisma.templateVersion.create({ data: { code: 'unified-v1', name: 'T' } });
  const set = await prisma.referenceSet.create({ data: { templateVersionId: template.id, scopeKey: 'TEMPLATE' } });
  await prisma.statusCode.createMany({
    data: TEMPLATE_STATUS_CODES.map(([code, category], seq) => ({ referenceSetId: set.id, code, description: code, category, seq })),
  });
  return template.id;
}
