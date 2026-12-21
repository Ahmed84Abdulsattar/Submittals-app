import type { LogType } from '@innovo/contracts';
import { ReportProjectNotFoundError } from '../domain/errors';
import type { ProjectDirectory, ReportProject, RowRead, SourceFileDirectory, SubmittalReader } from './ports';
import type { ProjectInput } from './kpi-summary';

/** Everything the rules need for one project: header + settings, rows + corrections, active source files. */
export async function loadProjectInput(
  submittals: SubmittalReader,
  files: SourceFileDirectory,
  project: ReportProject,
  /** Only this log's rows (D52: KPIs, months and subcontractors are one log type); every log when left out. */
  logType?: LogType,
  /** `fresh` for a month close: the rows as its transaction sees them, never from the log cache. */
  read: RowRead = 'cached',
): Promise<ProjectInput> {
  const [data, stamps] = await Promise.all([
    submittals.loadProjectRows(project.id, logType, read),
    files.activeFiles(project.id),
  ]);
  return { project, data, files: stamps };
}

/**
 * `loadProjectInput` of many projects (P1, the portfolio): rows, corrections and active files of ALL of them in a
 * fixed number of batched reads, not three per project. In the order of `projects`.
 */
export async function loadProjectInputs(
  submittals: SubmittalReader,
  files: SourceFileDirectory,
  projects: readonly ReportProject[],
  logType?: LogType,
): Promise<ProjectInput[]> {
  if (projects.length === 0) return [];
  const ids = projects.map((p) => p.id);
  const [data, stamps] = await Promise.all([submittals.loadProjectsRows(ids, logType), files.activeFilesOf(ids)]);
  return projects.map((project) => ({
    project,
    data: data.get(project.id) ?? { rows: [], corrections: [] },
    files: stamps.get(project.id) ?? [],
  }));
}

export async function requireProject(projects: ProjectDirectory, projectId: string): Promise<ReportProject> {
  const found = await projects.find(projectId);
  if (found === null) throw new ReportProjectNotFoundError(projectId);
  return found;
}
