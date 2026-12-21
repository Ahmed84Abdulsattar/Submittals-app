import { writePlainWorkbook } from '@innovo/importer';
import { describe, expect, it } from 'vitest';
import type { AnalysisMappingRequired, ImportMapping } from '@innovo/contracts';
import {
  expectProblem,
  genericLogFile,
  GENERIC_ROWS,
  importLog,
  PROJECT_CODE,
  settled,
  type Clients,
  type Shared,
} from './helpers';

/** An old-format Material log with recognised columns (the contract project's MS log is unified already). */
function oldMaterialLog(): File {
  const header = ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Consultant Code'];
  const rows = [['P-1', 0, 'Paint', '2026-08-01', '2026-08-10', 'C']];
  return new File([writePlainWorkbook([{ name: 'Log', header, rows }]) as BlobPart], 'old-ms.xlsx');
}

/**
 * Old-format logs on the Import page (ADR-0011, D23, D30): `legacy:import` only, refused once the log switched to the
 * unified file, and a layout nobody registered is mapped once and recognised from then on. The rules that need a real
 * legacy workbook (rows counted per submittal, the LEGACY_SWITCH hold) are in legacy-switch-tests.
 */
export function describeLegacy(clients: Clients, shared: Shared): void {
  const { admin, tm, engineer } = clients;
  const SD = { logType: 'SD' as const, projectCode: PROJECT_CODE };
  /** The admin's answer to the detection: the proposal plus the header that holds the status. */
  const mapping: ImportMapping = {
    sheet: 'Log',
    headerRow: 1,
    columns: {
      submittalRef: 'Transmittal No',
      rev: 'Revision',
      dateSubmitted: 'Date Submitted',
      title: 'Subject',
      status: 'Outcome',
    },
  };

  describe('old-format import', () => {
    it('is for admins only (legacy:import)', async () => {
      for (const client of [tm, engineer]) {
        const analysis = await client.analyseUpload(genericLogFile());
        if (analysis.outcome === 'REFUSED') throw new TypeError(analysis.message);
        expect(analysis.canCommit).toBe(false);
        await expectProblem(
          client.commitImport(analysis.uploadId, { ...SD, mapping }),
          403,
          'FORBIDDEN',
        );
      }
    });

    it('refuses an old-format file once the log has switched to unified: 409 LEGACY_UPLOAD_REFUSED', async () => {
      await expectProblem(
        importLog(admin, oldMaterialLog(), { logType: 'MS', projectCode: PROJECT_CODE }),
        409,
        'CONFLICT',
        'LEGACY_UPLOAD_REFUSED',
      );
    });

    describe('generic layout (D23): detect, map, import', () => {
      let upload: AnalysisMappingRequired;

      it('analyses MAPPING_REQUIRED with the detection when a required field has no header, and writes nothing', async () => {
        const before = (await admin.listSourceFiles(shared.projectId)).items.length;
        const result = await admin.analyseUpload(genericLogFile());
        if (result.outcome !== 'MAPPING_REQUIRED') throw new TypeError(`got ${result.outcome}`);
        upload = result;
        expect(result).toMatchObject({ format: 'LEGACY', sheet: 'Log', canCommit: true });
        const sheet = result.sheets[0];
        expect(sheet?.headerRow).toBe(1);
        expect(sheet?.proposed['submittalRef']).toBe('Transmittal No');
        expect(sheet?.missing).toContain('status');
        expect(sheet?.sampleRows[0]?.slice(0, 5)).toEqual([
          'SD-001',
          '0',
          '2026-01-12',
          'Facade bracket drawings',
          'A',
        ]);
        expect(sheet?.sampleRows.length).toBeLessThanOrEqual(5);
        expect(sheet?.headers.map((h) => h.header)).toContain('Outcome');
        expect(result.fields.find((f) => f.field === 'status')?.required).toBe(true);
        expect((await admin.listSourceFiles(shared.projectId)).items).toHaveLength(before);
      });

      it('refuses a mapping without the status or with a header the file lacks (400 LEGACY_MAPPING_INVALID)', async () => {
        const columns = { ...mapping.columns };
        delete columns['status'];
        await expectProblem(
          admin.commitImport(upload.uploadId, { ...SD, mapping: { ...mapping, columns } }),
          400,
          'VALIDATION_FAILED',
          'LEGACY_MAPPING_INVALID',
        );
        const wrong = { ...mapping.columns, status: 'No such header' };
        await expectProblem(
          admin.commitImport(upload.uploadId, { ...SD, mapping: { ...mapping, columns: wrong } }),
          400,
          'VALIDATION_FAILED',
          'LEGACY_MAPPING_INVALID',
        );
      });

      it('imports with the mapping and saves it as the project profile; the upload is then used up', async () => {
        const run = await admin.commitImport(upload.uploadId, { ...SD, mapping });
        expect(run.counts.new).toBe(GENERIC_ROWS.length);
        await expectProblem(
          admin.commitImport(upload.uploadId, { ...SD, mapping }),
          410,
          'UPLOAD_EXPIRED',
        );
      });

      it('recognises the same layout next time and imports without a mapping', async () => {
        const run = await importLog(admin, genericLogFile('again.xlsx'), SD);
      const again = await settled(admin, shared.projectId, run);
        expect(again.status).toMatch(/SUCCEEDED/);
        expect(again.source).toBe('LEGACY');
      });
    });
  });
}
