import type { ReferenceLists, SubcontractorMerge } from '@innovo/contracts';
import type { ProjectSettings, SubcontractorAlias } from '@innovo/domain';
import { projectSettingsFromImport } from '@innovo/importer';
import type { MockDb } from '../db';
import type { StoredCorrection, StoredFile, StoredProject, StoredRow } from '../stored';

/** A stored project with the company-wide merged subcontractor names its rules apply (ADR-0015 A2). */
export type ProjectWithAliases = StoredProject & { readonly subcontractorAliases?: readonly SubcontractorAlias[] };

export const aliasesOf = (merges: readonly SubcontractorMerge[]): SubcontractorAlias[] =>
  merges.map((m) => ({ fromKey: m.from.key, toKey: m.into.key, toName: m.into.name }));

/** Everything the model functions need about one project, loaded together. */
export interface ProjectData {
  readonly project: ProjectWithAliases;
  readonly rows: StoredRow[];
  readonly corrections: StoredCorrection[];
  readonly files: StoredFile[];
}

export async function loadProjectData(db: MockDb, project: StoredProject): Promise<ProjectData> {
  const [rows, corrections, files, merges] = await Promise.all([
    db.all(project.id, 'rows'),
    db.all(project.id, 'corrections'),
    db.all(project.id, 'files'),
    db.subcontractorMerges(),
  ]);
  return { project: { ...project, subcontractorAliases: aliasesOf(merges) }, rows, corrections, files };
}

/** The domain settings of a project: its Lists, review days (I4 / I5) and rejection target. */
export function settingsOf(project: ProjectWithAliases): ProjectSettings {
  const settings = projectSettingsFromImport(
    project.lists,
    { rev0: project.reviewDaysRev0, resubmission: project.reviewDaysResubmission },
    project.rejectionTarget,
  );
  return { ...settings, subcontractorAliases: project.subcontractorAliases ?? [] };
}

/** GET /projects/{id}/reference-lists. */
export function referenceListsOf(project: StoredProject): ReferenceLists {
  const settings = settingsOf(project);
  return {
    disciplines: settings.disciplines.map((d) => ({
      code: d.code,
      name: d.name,
      variants: [...(d.variants ?? [])],
      fallback: d.fallback === true,
    })),
    categories: settings.categories.map((c) => ({ ...c })),
    materialItems: settings.materialItems.map((m) => ({ ...m })),
    statusCodes: settings.statusCodes.map((s) => ({ ...s })),
    locations: {
      location1: [...settings.locations.location1],
      location2: [...settings.locations.location2],
      location3: [...settings.locations.location3],
    },
  };
}
