import { describe, expect, it } from 'vitest';
import {
  isMappingRequired,
  type ConfirmLegacyMapping,
  type LegacyMappingRequired,
} from '@innovo/contracts';
import {
  expectProblem,
  genericLogFile,
  GENERIC_ROWS,
  logFile,
  textFile,
  type Clients,
  type Shared,
} from './helpers';
import type { ContractTarget } from './target';

/**
 * Legacy upload (ADR-0011): admin only, a profile is required, nothing is guessed. The rules that need a real legacy
 * workbook (rows counted per submittal, history left out of the KPIs, the LEGACY_SWITCH hold) are in legacy-flow-tests.
 */
export function describeLegacy(clients: Clients, target: ContractTarget, shared: Shared): void {
  const { admin, tm, engineer } = clients;
  const fields = { logType: 'MS' as const, profileId: 'legacy-i128-ms-v1' };
  /** The Shop Drawing log of the contract project has no unified data yet, so a legacy file is still accepted there. */
  const sdFields = { logType: 'SD' as const, profileId: 'legacy-i128-sd-v1' };

  /** The admin's answer to the detection: the proposal plus the header that holds the status. */
  const confirmation = (uploadId: string): ConfirmLegacyMapping => ({
    uploadId,
    logType: 'SD',
    sheet: 'Log',
    headerRow: 1,
    columns: {
      submittalRef: 'Transmittal No',
      rev: 'Revision',
      dateSubmitted: 'Date Submitted',
      title: 'Subject',
      status: 'Outcome',
    },
  });

  describe('legacy upload', () => {
    it('is admin only', async () => {
      await expectProblem(
        engineer.uploadLegacyFile(shared.projectId, textFile(), fields),
        403,
        'FORBIDDEN',
      );
      await expectProblem(
        tm.uploadLegacyFile(shared.projectId, textFile(), fields),
        403,
        'FORBIDDEN',
      );
    });

    it('without a profile the layout is detected: a file that is not a workbook is 422 IMPORT_FILE_INVALID', async () => {
      const error = await expectProblem(
        admin.uploadLegacyLog(shared.projectId, textFile(), { logType: 'SD' }),
        422,
        'IMPORT_FILE_INVALID',
      );
      expect(error.problem?.errors?.[0]?.code).toBe('NOT_XLSX');
    });

    it('refuses a legacy file once the log has switched to unified: 409 LEGACY_UPLOAD_REFUSED', async () => {
      await expectProblem(
        admin.uploadLegacyFile(shared.projectId, logFile(), fields),
        409,
        'CONFLICT',
        'LEGACY_UPLOAD_REFUSED',
      );
    });

    it('does not take a unified workbook for a legacy log: 422 IMPORT_FILE_INVALID', async () => {
      const error = await expectProblem(
        admin.uploadLegacyFile(shared.projectId, logFile(), sdFields),
        422,
        'IMPORT_FILE_INVALID',
      );
      expect([
        'LEGACY_PROFILE_NOT_RECOGNISED',
        'PROJECT_CODE_MISMATCH',
        'SHEET_NOT_FOUND',
      ]).toContain(error.problem?.errors?.[0]?.code);
    });
    describe('generic layout (D23): detect, map, confirm', () => {
      let upload: LegacyMappingRequired;

      it('answers MAPPING_REQUIRED with the detection when a required field has no header, and writes nothing', async () => {
        const before = (await admin.listSourceFiles(shared.projectId)).items.length;
        const result = await admin.uploadLegacyLog(shared.projectId, genericLogFile(), {
          logType: 'SD',
        });
        expect(isMappingRequired(result)).toBe(true);
        if (!isMappingRequired(result)) return;
        upload = result;
        expect(result).toMatchObject({ outcome: 'MAPPING_REQUIRED', logType: 'SD', sheet: 'Log' });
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

      it('is for admins only', async () => {
        for (const client of [tm, engineer]) {
          await expectProblem(
            client.confirmLegacyMapping(shared.projectId, confirmation(upload.uploadId)),
            403,
            'FORBIDDEN',
          );
        }
      });

      it('refuses a bad mapping (400 LEGACY_MAPPING_INVALID) and an unknown upload (404)', async () => {
        const columns = { ...confirmation(upload.uploadId).columns };
        delete columns['status'];
        await expectProblem(
          admin.confirmLegacyMapping(shared.projectId, {
            ...confirmation(upload.uploadId),
            columns,
          }),
          400,
          'VALIDATION_FAILED',
          'LEGACY_MAPPING_INVALID',
        );
        await expectProblem(
          admin.confirmLegacyMapping(shared.projectId, {
            ...confirmation(upload.uploadId),
            columns: { ...confirmation(upload.uploadId).columns, status: 'No such header' },
          }),
          400,
          'VALIDATION_FAILED',
          'LEGACY_MAPPING_INVALID',
        );
        await expectProblem(
          admin.confirmLegacyMapping(shared.projectId, confirmation('nope')),
          404,
          'NOT_FOUND',
        );
      });

      it('saves the confirmed mapping as the project profile and imports the stored upload', async () => {
        const run = await admin.confirmLegacyMapping(
          shared.projectId,
          confirmation(upload.uploadId),
        );
        expect(run.counts.new).toBe(GENERIC_ROWS.length);
        const profiles = await admin.listMappingProfiles({
          kind: 'LEGACY',
          projectId: shared.projectId,
          logType: 'SD',
        });
        expect(profiles.items.some((p) => p.id.startsWith('legacy-custom-'))).toBe(true);
        await expectProblem(
          admin.confirmLegacyMapping(shared.projectId, confirmation(upload.uploadId)),
          404,
          'NOT_FOUND',
        );
      });

      it('recognises the same layout next time and imports without asking', async () => {
        const again = await admin.uploadLegacyLog(shared.projectId, genericLogFile('again.xlsx'), {
          logType: 'SD',
        });
        expect(isMappingRequired(again)).toBe(false);
      });
    });
  });
}
