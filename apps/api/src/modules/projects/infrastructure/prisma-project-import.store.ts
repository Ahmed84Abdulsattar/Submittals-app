import { resolveDiscipline, type DisciplineDefinition } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, lockProjectLists, type DbClient } from '../../../database';
import type {
  ImportedProjectData,
  ProjectHeader,
  ProjectImportStore,
  StoredLists,
} from '../application';
import { PrismaProjectRepository } from './prisma-project.repository';

/** Template version used when neither the file nor the project names one (the first unified template). */
const FALLBACK_TEMPLATE_CODE = 'unified-v1';
/** Scope key of the template-version default set, which holds the canonical disciplines (ADR-0017 A1). */
const TEMPLATE_SCOPE_KEY = 'TEMPLATE';

/** A canonical discipline of the template set with its row id. */
interface CanonicalDiscipline extends DisciplineDefinition {
  readonly id: string;
}

interface HeaderPatch {
  name?: string;
  client?: string;
  consultant?: string;
  mainContractor?: string;
  reviewDaysRev0?: number;
  reviewDaysResubmission?: number;
}

/** Header cells of a file as a project update: only what the file actually says (nulls leave the stored value). */
function headerPatch(header: ImportedProjectData['header']): HeaderPatch {
  if (header === null) return {};
  return {
    ...(header.name === null ? {} : { name: header.name }),
    ...(header.client === null ? {} : { client: header.client }),
    ...(header.consultant === null ? {} : { consultant: header.consultant }),
    ...(header.mainContractor === null ? {} : { mainContractor: header.mainContractor }),
    ...(header.reviewDays === null
      ? {}
      : {
          reviewDaysRev0: header.reviewDays.rev0,
          reviewDaysResubmission: header.reviewDays.resubmission,
        }),
  };
}

/**
 * Writes what a unified file says about its project: header cells, review days (I4 / I5), the project's own Lists
 * (reference set + locations). A project from an unknown Project Code is created with no members.
 */
@Injectable()
export class PrismaProjectImportStore implements ProjectImportStore {
  constructor(
    @Inject(TransactionRunner) private readonly runner: TransactionRunner,
    @Inject(PrismaProjectRepository) private readonly projects: PrismaProjectRepository,
  ) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  /**
   * Rows created on first use (project, template version, reference set) are written with INSERT ... ON CONFLICT DO
   * NOTHING and then read: two imports registering the same row at once both succeed (the second waits for the first
   * and finds its row). Catching P2002 instead does not work inside the sync's transaction, which the error aborts.
   */
  async register(code: string, approvedAt: Date | null, data: ImportedProjectData): Promise<{ project: ProjectHeader; created: boolean }> {
    const existing = await this.projects.findByCode(code);
    if (existing !== null) return { project: existing, created: false };
    const templateVersionId = await this.templateVersionId(data.templateVersion, null);
    const created = await this.db.project.createManyAndReturn({
      data: [{ code, name: data.header?.name ?? code, status: approvedAt === null ? 'PENDING' : 'ACTIVE', approvedAt, templateVersionId, ...headerPatch(data.header) }],
      skipDuplicates: true,
      select: { id: true },
    });
    const id = created[0]?.id;
    // Another import registered the same Project Code meanwhile: its project (and its Lists) win.
    if (id === undefined) return { project: await this.required((await this.projects.findByCode(code))?.id ?? ''), created: false };
    await this.storeLists(id, templateVersionId, data.lists);
    return { project: await this.required(id), created: true };
  }

  async activatePending(projectId: string, at: Date): Promise<boolean> {
    const { count } = await this.db.project.updateMany({ where: { id: projectId, status: 'PENDING' }, data: { status: 'ACTIVE', approvedAt: at } });
    return count > 0;
  }

  async applyImported(projectId: string, data: ImportedProjectData): Promise<void> {
    const current = await this.db.project.findUniqueOrThrow({
      where: { id: projectId },
      select: { templateVersionId: true },
    });
    const templateVersionId = await this.templateVersionId(
      data.templateVersion,
      current.templateVersionId,
    );
    await this.db.project.update({
      where: { id: projectId },
      data: {
        ...headerPatch(data.header),
        templateVersionId,
        ...(data.at === null ? {} : { lastSyncedAt: data.at }),
      },
    });
    await this.storeLists(projectId, templateVersionId, data.lists);
  }

  async nameIfUnnamed(projectId: string, name: string): Promise<void> {
    const current = await this.db.project.findUnique({ where: { id: projectId }, select: { code: true, name: true } });
    if (current === null) return;
    const unnamed = current.name.trim() === '' || current.name.trim().toLowerCase() === current.code.toLowerCase();
    if (unnamed) await this.db.project.update({ where: { id: projectId }, data: { name } });
  }

  private async required(id: string): Promise<ProjectHeader> {
    const header = await this.projects.findById(id);
    if (header === null) throw new Error('project vanished while it was being registered');
    return header;
  }

  /** The file's template version (created on first use), else the project's current one, else the first one. */
  private async templateVersionId(code: string | null, current: string | null): Promise<string> {
    if (code !== null) return this.ensureTemplateVersion(code, `Unified submittal logs, ${code}`);
    if (current !== null) return current;
    const first = await this.db.templateVersion.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true } });
    return first?.id ?? this.ensureTemplateVersion(FALLBACK_TEMPLATE_CODE, 'Unified submittal logs, template v1');
  }

  private async ensureTemplateVersion(code: string, name: string): Promise<string> {
    await this.db.templateVersion.createMany({ data: [{ code, name }], skipDuplicates: true });
    return (await this.db.templateVersion.findUniqueOrThrow({ where: { code }, select: { id: true } })).id;
  }

  /**
   * Replaces the project's own reference set and location lists with the file's (nothing else points at them). The SD,
   * MS and AB files of a project share this one set, but their Lists sheets differ: an SD / AB Lists has no Material Item
   * block, an MS Lists no Location blocks. A block the file does not carry keeps the stored one, or an SD sync would
   * wipe the material items every MS row is classified by (and an MS sync the SD locations).
   */
  private async storeLists(
    projectId: string,
    templateVersionId: string,
    lists: StoredLists | null,
  ): Promise<void> {
    if (lists === null) return;
    // The SD, MS and AB syncs of a project hold different log locks but replace the same Lists: one at a time. (Today
    // the project row update / the reference-set insert before this also order them; the lock does not rely on that.)
    await lockProjectLists(this.db, projectId);
    await this.db.referenceSet.createMany({ data: [{ templateVersionId, projectId, scopeKey: projectId }], skipDuplicates: true });
    const set = await this.db.referenceSet.findUniqueOrThrow({
      where: { templateVersionId_scopeKey: { templateVersionId, scopeKey: projectId } },
      select: { id: true },
    });
    const referenceSetId = set.id;
    const materialItems =
      lists.materialItems.length > 0 ? lists.materialItems : await this.storedMaterialItems(referenceSetId);
    const hasLocations = Object.values(lists.locations).some((line) => line.length > 0);
    await this.clear(referenceSetId, hasLocations ? projectId : null);
    const disciplines = await this.canonicalDisciplines(templateVersionId);
    const groupIds = await this.insertGroups(referenceSetId, lists);
    const categoryIds = await this.insertCategories(referenceSetId, lists, groupIds, disciplines);
    await this.db.materialItem.createMany({
      data: materialItems.flatMap((m, seq) => {
        const categoryId = categoryIds.get(m.category);
        return categoryId === undefined ? [] : [{ referenceSetId, name: m.name, categoryId, seq }];
      }),
      skipDuplicates: true,
    });
    await this.db.statusCode.createMany({
      data: lists.statusCodes.map((s, seq) => ({ referenceSetId, ...s, seq })),
    });
    if (hasLocations) await this.insertLocations(projectId, lists);
  }

  /** The set's material items with their category names (re-linked by name to the re-created categories). */
  private async storedMaterialItems(referenceSetId: string): Promise<StoredLists['materialItems']> {
    const rows = await this.db.materialItem.findMany({
      where: { referenceSetId },
      include: { category: { select: { name: true } } },
      orderBy: { seq: 'asc' },
    });
    return rows.map((r) => ({ name: r.name, category: r.category.name }));
  }

  /** Empties the set; the project's locations too unless `locationsOf` is null (the file has none, the stored stay). */
  private async clear(referenceSetId: string, locationsOf: string | null): Promise<void> {
    const where = { referenceSetId };
    await this.db.materialItem.deleteMany({ where });
    await this.db.category.deleteMany({ where });
    await this.db.categoryGroup.deleteMany({ where });
    await this.db.discipline.deleteMany({ where });
    await this.db.statusCode.deleteMany({ where });
    if (locationsOf !== null) await this.db.locationValue.deleteMany({ where: { projectId: locationsOf } });
  }

  /**
   * The template set's disciplines: the file's own Discipline table is ignored (ADR-0017 A3), its categories point to
   * these. Removes the project set's old discipline rows (nothing points at them once the categories are re-stored).
   */
  private async canonicalDisciplines(templateVersionId: string): Promise<CanonicalDiscipline[]> {
    // Same set as the reader: the version's template set, else the oldest one (a version first named by a file).
    const set =
      (await this.templateSet(templateVersionId)) ?? (await this.templateSet(undefined));
    if (set === null) return [];
    const rows = await this.db.discipline.findMany({
      where: { referenceSetId: set.id },
      include: { variants: { select: { code: true } } },
      orderBy: { seq: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      variants: r.variants.map((v) => v.code),
      fallback: r.isFallback,
    }));
  }

  private templateSet(templateVersionId: string | undefined): Promise<{ id: string } | null> {
    return this.db.referenceSet.findFirst({
      where: { scopeKey: TEMPLATE_SCOPE_KEY, ...(templateVersionId === undefined ? {} : { templateVersionId }) },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
  }

  /**
   * A category's Default Discipline (Lists column E, any variant) -> the canonical discipline's id (ADR-0017 A6).
   * Blank -> none (the rules count it as the fallback); unknown -> the fallback discipline.
   */
  private disciplineIdOf(value: string, disciplines: readonly CanonicalDiscipline[]): string | null {
    const resolved = resolveDiscipline(value, disciplines);
    if (resolved.match === 'BLANK') return null;
    return disciplines.find((d) => d.code === resolved.code)?.id ?? null;
  }

  private async insertGroups(referenceSetId: string, lists: StoredLists): Promise<Map<string, string>> {
    const groups = new Map<string, string>();
    for (const c of lists.categories) if (!groups.has(c.group)) groups.set(c.group, c.groupCode);
    const rows = await this.db.categoryGroup.createManyAndReturn({
      data: [...groups].map(([name, code], seq) => ({ referenceSetId, code, name, seq })),
      select: { id: true, name: true },
    });
    return new Map(rows.map((r) => [r.name, r.id]));
  }

  private async insertCategories(
    referenceSetId: string,
    lists: StoredLists,
    groupIds: Map<string, string>,
    disciplines: readonly CanonicalDiscipline[],
  ): Promise<Map<string, string>> {
    const rows = await this.db.category.createManyAndReturn({
      data: lists.categories.flatMap((c, seq) => {
        const groupId = groupIds.get(c.group);
        if (groupId === undefined) return [];
        return [
          {
            referenceSetId,
            // The Seq column ("1.04") is the leading token of the category name.
            seqCode: c.name.split(' ')[0] ?? '',
            name: c.name,
            groupId,
            defaultDisciplineId: this.disciplineIdOf(c.defaultDiscipline, disciplines),
            seq,
          },
        ];
      }),
      skipDuplicates: true,
      select: { id: true, name: true },
    });
    return new Map(rows.map((r) => [r.name, r.id]));
  }

  private async insertLocations(projectId: string, lists: StoredLists): Promise<void> {
    const lines = [lists.locations.location1, lists.locations.location2, lists.locations.location3];
    await this.db.locationValue.createMany({
      data: lines.flatMap((values, index) =>
        [...new Set(values)].map((value, seq) => ({ projectId, line: index + 1, value, seq })),
      ),
      skipDuplicates: true,
    });
  }
}
