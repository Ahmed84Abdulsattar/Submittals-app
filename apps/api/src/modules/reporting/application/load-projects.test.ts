import { describe, expect, it } from 'vitest';
import { loadProjectInputs } from './reference-kpis.fixture';
import type { ProjectRows, ReportProject, SourceFileDirectory, SourceFileStamp, SubmittalReader } from './ports';

/** The reference portfolio answer (KPIs, subcontractors) reads rows, corrections and files of ALL projects in batched reads. */

const project = (id: string) => ({ id, code: id, name: id, status: 'ACTIVE', settings: {} }) as unknown as ReportProject;
const stamp = (id: string): SourceFileStamp => ({ id: `file-${id}`, logType: 'SD', eTag: null, lastSavedAt: '2026-10-19T08:00:00.000Z' });

function ports() {
  const calls: string[] = [];
  const submittals = {
    loadProjectRows: (id: string) => Promise.reject(new TypeError(`per-project read of ${id}`)),
    loadProjectsRows: (ids: readonly string[], logType?: string) => {
      calls.push(`rows:${ids.join(',')}:${logType ?? 'all'}`);
      const map = new Map<string, ProjectRows>(ids.filter((id) => id !== 'empty').map((id) => [id, { rows: [], corrections: [] }]));
      return Promise.resolve(map);
    },
  } as unknown as SubmittalReader;
  const files: SourceFileDirectory = {
    activeFiles: (id) => Promise.reject(new TypeError(`per-project read of ${id}`)),
    activeFilesOf: (ids) => {
      calls.push(`files:${ids.join(',')}`);
      return Promise.resolve(new Map(ids.filter((id) => id !== 'empty').map((id) => [id, [stamp(id)]] as const)));
    },
  };
  return { calls, submittals, files };
}

describe('loadProjectInputs', () => {
  it('one read of rows and one of files for all the projects, inputs in the projects\' order', async () => {
    const { calls, submittals, files } = ports();
    const inputs = await loadProjectInputs(submittals, files, [project('b'), project('a')], 'MS');
    expect(calls).toEqual(['rows:b,a:MS', 'files:b,a']);
    expect(inputs.map((i) => [i.project.id, i.files.map((f) => f.id)])).toEqual([['b', ['file-b']], ['a', ['file-a']]]);
  });

  it('a project the reads do not know gets no rows and no files; no projects, no reads', async () => {
    const { calls, submittals, files } = ports();
    const [input] = await loadProjectInputs(submittals, files, [project('empty')]);
    expect(input).toMatchObject({ data: { rows: [], corrections: [] }, files: [] });
    expect(await loadProjectInputs(submittals, files, [])).toEqual([]);
    expect(calls).toEqual(['rows:empty:all', 'files:empty']);
  });
});
