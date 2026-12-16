import { Inject, Injectable } from '@nestjs/common';
import type { ReferenceLists, StatusCodeDefinition } from '@innovo/contracts';
import type { SubcontractorAlias } from '@innovo/domain';
import { TransactionRunner, type DbClient } from '../../../database';
import type { ReferenceReader } from '../application';
import { TEMPLATE_SCOPE_KEY, appliedSets, groupBy, type AppliedSets } from './reference-sets';
import { onlyUuids } from './uuid';

type Lists = ReferenceLists;
const present = (ids: readonly (string | null)[]): string[] => [...new Set(ids.filter((id): id is string => id !== null))];

/**
 * Reference lists of projects read from the code-list tables: the project's own set when its Lists sheet defined one,
 * else the template-version defaults (data, never constants: CONTRIBUTING.md 4.7); which set applies is `appliedSets`.
 * Batched (P1): any number of projects costs the same dozen statements (`project_id = ANY`), not a dozen per project.
 */
@Injectable()
export class PrismaReferenceReader implements ReferenceReader {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  async statusCodesOf(projectId: string): Promise<StatusCodeDefinition[]> {
    const setId = (await this.applied(onlyUuids([projectId]))).get(projectId)?.statusCodes ?? null;
    return setId === null ? [] : ((await this.statusCodes([setId])).get(setId) ?? []);
  }

  subcontractorAliases(): Promise<readonly SubcontractorAlias[]> {
    return this.db.subcontractorAlias.findMany({ select: { fromKey: true, toKey: true, toName: true }, orderBy: { fromKey: 'asc' } });
  }

  async listsOf(projectId: string): Promise<Lists> {
    return (await this.listsOfMany([projectId])).get(projectId) ?? emptyLists();
  }

  async listsOfMany(projectIds: readonly string[]): Promise<Map<string, Lists>> {
    const ids = onlyUuids([...new Set(projectIds)]);
    const applied = await this.applied(ids);
    const sets = [...applied.values()];
    const [disciplines, categories, materialItems, statusCodes, locations] = await Promise.all([
      this.disciplines(present(sets.map((s) => s.disciplines))),
      this.categories(present(sets.map((s) => s.lists))),
      this.materialItems(present(sets.map((s) => s.lists))),
      this.statusCodes(present(sets.map((s) => s.statusCodes))),
      this.locations(ids),
    ]);
    const of = <T>(map: Map<string, T[]>, id: string | null): T[] => (id === null ? [] : (map.get(id) ?? []));
    return new Map(
      ids.map((id) => {
        const s = applied.get(id) ?? { lists: null, statusCodes: null, disciplines: null };
        const lists: Lists = {
          disciplines: of(disciplines, s.disciplines),
          categories: of(categories, s.lists),
          materialItems: of(materialItems, s.lists),
          statusCodes: of(statusCodes, s.statusCodes),
          locations: locations.get(id) ?? emptyLists().locations,
        };
        return [id, lists] as const;
      }),
    );
  }

  /** The sets that apply to each project: two statements for any number of projects. */
  private async applied(ids: readonly string[]): Promise<Map<string, AppliedSets>> {
    if (ids.length === 0) return new Map();
    const [projects, sets] = await Promise.all([
      this.db.project.findMany({ where: { id: { in: [...ids] } }, select: { id: true, templateVersionId: true } }),
      this.db.referenceSet.findMany({
        where: { OR: [{ projectId: { in: [...ids] } }, { scopeKey: TEMPLATE_SCOPE_KEY }] },
        select: { id: true, projectId: true, templateVersionId: true, scopeKey: true, _count: { select: { statusCodes: true } } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);
    const versions = new Map(projects.map((p) => [p.id, p.templateVersionId] as const));
    const candidates = sets.map((s) => ({ ...s, statusCodes: s._count.statusCodes }));
    return new Map(ids.map((id) => [id, appliedSets(id, versions.get(id) ?? null, candidates)] as const));
  }

  private async disciplines(setIds: readonly string[]): Promise<Map<string, Lists['disciplines']>> {
    if (setIds.length === 0) return new Map();
    const rows = await this.db.discipline.findMany({
      where: { referenceSetId: { in: [...setIds] } },
      include: { variants: { select: { code: true }, orderBy: { codeKey: 'asc' } } },
      orderBy: [{ seq: 'asc' }, { code: 'asc' }],
    });
    return mapGroups(groupBy(rows, (r) => r.referenceSetId), (r) => ({
      code: r.code,
      name: r.name,
      variants: r.variants.map((v) => v.code),
      fallback: r.isFallback,
    }));
  }

  private async categories(setIds: readonly string[]): Promise<Map<string, Lists['categories']>> {
    if (setIds.length === 0) return new Map();
    const rows = await this.db.category.findMany({
      where: { referenceSetId: { in: [...setIds] } },
      include: { group: true, defaultDiscipline: true },
      orderBy: { seq: 'asc' },
    });
    return mapGroups(groupBy(rows, (r) => r.referenceSetId), (r) => ({
      name: r.name,
      group: r.group.name,
      groupCode: r.group.code,
      defaultDiscipline: r.defaultDiscipline?.code ?? '',
    }));
  }

  private async materialItems(setIds: readonly string[]): Promise<Map<string, Lists['materialItems']>> {
    if (setIds.length === 0) return new Map();
    const rows = await this.db.materialItem.findMany({
      where: { referenceSetId: { in: [...setIds] } },
      include: { category: { select: { name: true } } },
      orderBy: { seq: 'asc' },
    });
    return mapGroups(groupBy(rows, (r) => r.referenceSetId), (r) => ({ name: r.name, category: r.category.name }));
  }

  private async statusCodes(setIds: readonly string[]): Promise<Map<string, StatusCodeDefinition[]>> {
    if (setIds.length === 0) return new Map();
    const rows = await this.db.statusCode.findMany({ where: { referenceSetId: { in: [...setIds] } }, orderBy: { seq: 'asc' } });
    return mapGroups(groupBy(rows, (r) => r.referenceSetId), (row) => ({
      code: row.code as StatusCodeDefinition['code'],
      description: row.description,
      nextAction: row.nextAction,
      category: row.category,
      inDistribution: row.inDistribution,
    }));
  }

  private async locations(projectIds: readonly string[]): Promise<Map<string, Lists['locations']>> {
    if (projectIds.length === 0) return new Map();
    const rows = await this.db.locationValue.findMany({
      where: { projectId: { in: [...projectIds] } },
      orderBy: [{ line: 'asc' }, { seq: 'asc' }],
    });
    const byProject = groupBy(rows, (r) => r.projectId);
    return new Map(
      [...byProject].map(([id, list]) => {
        const line = (n: number): string[] => list.filter((r) => r.line === n).map((r) => r.value);
        return [id, { location1: line(1), location2: line(2), location3: line(3) }] as const;
      }),
    );
  }
}

function emptyLists(): Lists {
  return { disciplines: [], categories: [], materialItems: [], statusCodes: [], locations: { location1: [], location2: [], location3: [] } };
}

/** Maps the rows of each group. */
function mapGroups<R, T>(groups: Map<string, R[]>, map: (row: R) => T): Map<string, T[]> {
  return new Map([...groups].map(([key, rows]) => [key, rows.map(map)] as const));
}
