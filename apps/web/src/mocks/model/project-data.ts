import type { ReferenceLists } from '@innovo/contracts';
import type { ProjectSettings } from '@innovo/domain';
import { projectSettingsFromImport } from '@innovo/importer';
import type { MockDb } from '../db';
import type { StoredCorrection, StoredFile, StoredProject, StoredRow } from '../stored';

/** Everything the model functions need about one project, loaded together. */
export interface ProjectData {
  readonly project: StoredProject;
  readonly rows: StoredRow[];
  readonly corrections: StoredCorrection[];
  readonly files: StoredFile[];
}

export async function loadProjectData(db: MockDb, project: StoredProject): Promise<ProjectData> {
  const [rows, corrections, files] = await Promise.all([
    db.all(project.id, 'rows'),
    db.all(project.id, 'corrections'),
    db.all(project.id, 'files'),
  ]);
  return { project, rows, corrections, files };
}

/** The domain settings of a project: its Lists, review days (I4 / I5) and rejection target. */
export function settingsOf(project: StoredProject): ProjectSettings {
  return projectSettingsFromImport(
    project.lists,
    { rev0: project.reviewDaysRev0, resubmission: project.reviewDaysResubmission },
    project.rejectionTarget,
  );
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
