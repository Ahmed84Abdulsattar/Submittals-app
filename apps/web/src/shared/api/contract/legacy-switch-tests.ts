import { writePlainWorkbook } from '@innovo/importer';
import { afterAll, describe, expect, it } from 'vitest';
import { expectProblem, logFile, MS, type Clients } from './helpers';

const CODE = 'ctr-switch';
const OLD = 'old-ms-log.xlsx';

/** An old-format Material log whose columns are recognised: 3 rows, 2 submittals (one has two revisions). */
function oldMaterialLog(): File {
  const header = ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Consultant Code'];
  const rows = [
    ['P-1', 0, 'Paint', '2026-08-01', '2026-08-10', 'C'],
    ['P-1', 1, 'Paint', '2026-08-15', '2026-08-25', 'B'],
    ['P-2', 0, 'Tiles', '2026-08-02', '2026-08-12', 'A'],
  ];
  return new File([writePlainWorkbook([{ name: 'Log', header, rows }]) as BlobPart], OLD);
}

/** The switch to the current template and its undo (ADR-0011 A4): real figures before, nothing lost after. */
export function describeLegacySwitch(clients: Clients): void {
  const { admin } = clients;
  let projectId = '';
  let oldFile = '';
  let newFile = '';

  const importFile = async (file: File) => {
    const analysis = await admin.analyseUpload(file);
    if (analysis.outcome === 'REFUSED') throw new Error(`refused: ${analysis.message}`);
    const input = { logType: 'MS' as const, projectCode: CODE, projectName: 'Switch project' };
    if (analysis.outcome === 'READY') return admin.commitImport(analysis.uploadId, input);
    // The columns are recognised but the log type is not certain: the admin confirms the proposal.
    const sheet = analysis.sheets[0];
    if (sheet === undefined) throw new Error('no sheet detected');
    const columns = Object.fromEntries(Object.entries(sheet.proposed).filter(([, header]) => header !== ''));
    return admin.commitImport(analysis.uploadId, { ...input, mapping: { sheet: sheet.name, headerRow: sheet.headerRow, columns } });
  };
  const total = async () => (await admin.getKpis(projectId, MS)).tiles.total;

  describe('the switch from an old-format log, and undoing it', () => {
    afterAll(async () => {
      if (projectId !== '') await admin.deleteProject(projectId);
    });

    it('a project that only has an old-format log says when it was last updated', async () => {
      const run = await importFile(oldMaterialLog());
      projectId = run.projectId ?? '';
      oldFile = run.fileId;
      expect(await total()).toBe(2);
      const row = (await admin.listProjects('MS')).items.find((p) => p.id === projectId);
      expect(row?.lastSyncedAt).not.toBeNull();
      const legacy = (await admin.getProject(projectId)).sourceFiles.legacy;
      expect(legacy).toMatchObject([{ id: oldFile, logType: 'MS', status: 'ACTIVE' }]);
    });

    it('a held switch can be rejected: the run is DISCARDED and the old-format figures stay', async () => {
      const run = await importFile(logFile({ code: CODE }));
      expect(run.status).toBe('NEEDS_CONFIRMATION');
      const rejected = await admin.rejectSyncRun(projectId, run.id);
      expect(rejected.status).toBe('DISCARDED');
      await expectProblem(admin.confirmSyncRun(projectId, run.id), 409, 'CONFLICT');
      expect(await total()).toBe(2);
    });

    it('holds the first current-template file with the figures of both logs', async () => {
      const run = await importFile(logFile({ code: CODE }));
      newFile = run.fileId;
      expect(run.status).toBe('NEEDS_CONFIRMATION');
      const waiting = (await admin.getImportAttention()).waitingFiles.find((f) => f.id === newFile);
      expect(waiting).toMatchObject({
        status: 'WAITING',
        waitingRunId: run.id,
        counts: { added: 51, changed: 0, removed: 0 },
        waiting: { rows: 51, submittals: 40, oldFormat: { rows: 3, submittals: 2 }, holds: [{ code: 'LEGACY_SWITCH' }] },
      });
      expect(await total()).toBe(2);
      await admin.confirmSyncRun(projectId, run.id);
      expect(await total()).toBe(40);
    });

    it('undo says the old-format log comes back, and brings it back', async () => {
      const preview = await admin.previewFileAction(newFile, 'UNDO');
      expect(preview).toMatchObject({ allowed: true, willUse: { id: oldFile, fileName: OLD }, logBecomesEmpty: false });
      expect(preview.consequence).toContain(`The old-format log ${OLD} will be used again, with its 2 submittals.`);
      const result = await admin.runFileAction(newFile, 'UNDO');
      expect(result).toMatchObject({ file: { status: 'UNDONE' }, nowInUse: { id: oldFile, status: 'IN_USE' } });
      expect(await total()).toBe(2);
    });

    it('using the undone file again puts the old-format log aside once more', async () => {
      const preview = await admin.previewFileAction(newFile, 'REUSE');
      expect(preview.consequence).toContain(`The old-format log ${OLD} with its 2 submittals is put aside again`);
      await admin.runFileAction(newFile, 'REUSE');
      expect(await total()).toBe(40);
      expect((await admin.getFile(oldFile)).status).toBe('REPLACED');
    });

    it('deleting the file in use brings the old-format log back too', async () => {
      const preview = await admin.previewFileAction(newFile, 'DELETE');
      expect(preview).toMatchObject({ willUse: { id: oldFile }, logBecomesEmpty: false });
      await admin.runFileAction(newFile, 'DELETE');
      expect(await total()).toBe(2);
    });
  });
}
