import { describe, expect, it } from 'vitest';
import { expectProblem, genericLogFile, logFile, type Clients } from './helpers';

/**
 * Which Project Code a commit uses (decision D30): a current-template file belongs to the project of its cell C4,
 * so an edited code is refused; an old-format file has no C4, so the typed code wins.
 */
export function describeImportProjectCode(clients: Clients): void {
  const { admin } = clients;

  describe('project code at commit', () => {
    it('refuses a current-template file whose edited code differs from C4, creating nothing', async () => {
      const analysis = await admin.analyseUpload(logFile({ code: 'ctr-c4' }));
      if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
      const error = await expectProblem(
        admin.commitImport(analysis.uploadId, {
          logType: 'MS',
          projectCode: 'ctr-typed',
          projectName: 'Typed code',
        }),
        422,
        'IMPORT_FILE_INVALID',
        'PROJECT_CODE_MISMATCH',
      );
      expect(error.reason.code).toBe('PROJECT_CODE_MISMATCH');
      expect(error.reason.message).toContain('This file belongs to project ctr-c4 (cell C4).');
      const codes = (await admin.listAdminProjects()).items.map((p) => p.code);
      expect(codes).not.toContain('ctr-typed');
      expect(codes).not.toContain('ctr-c4');
    });

    it('accepts the same code in another case', async () => {
      const analysis = await admin.analyseUpload(logFile({ code: 'ctr-c4' }));
      if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
      const run = await admin.commitImport(analysis.uploadId, {
        logType: 'MS',
        projectCode: 'CTR-C4',
        projectName: 'Case only',
      });
      expect(run.status).toMatch(/SUCCEEDED/);
    });

    it('imports an old-format file into the typed project', async () => {
      const analysis = await admin.analyseUpload(genericLogFile('typed-code.xlsx'));
      if (analysis.outcome === 'REFUSED') throw new Error(`refused: ${analysis.message}`);
      const run = await admin.commitImport(analysis.uploadId, {
        logType: 'SD',
        projectCode: 'ctr-old',
        projectName: 'Old format, typed code',
        ...(analysis.outcome === 'MAPPING_REQUIRED'
          ? {
              mapping: {
                sheet: 'Log',
                headerRow: 1,
                columns: {
                  submittalRef: 'Transmittal No',
                  rev: 'Revision',
                  dateSubmitted: 'Date Submitted',
                  title: 'Subject',
                  status: 'Outcome',
                },
              },
            }
          : {}),
      });
      const project = await admin.getProject(run.projectId ?? '');
      expect(project).toMatchObject({ code: 'ctr-old', name: 'Old format, typed code' });
    });
  });
}
