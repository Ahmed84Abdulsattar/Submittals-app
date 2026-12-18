import type { Submittal } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { editRow, expectProblem, logFile, type Clients, type Shared } from './helpers';
import type { ContractTarget } from './target';

const REASON = 'The consultant stamp was read from the wrong transmittal.';

/** Corrections after a new Excel version (ADR-0012): auto-resolve, conflict, TM decision, and the kill switch. */
export function describeReconciliation(
  clients: Clients,
  target: ContractTarget,
  shared: Shared,
  row: () => Submittal,
): void {
  const { admin, tm, engineer, viewer } = clients;

  describe('reconciliation on the next sync', () => {
    it('resolves a correction when Excel now holds the same value', async () => {
      await tm.createCorrection(shared.projectId, row().id, {
        field: 'remarks',
        value: 'Checked on site',
        reason: REASON,
      });
      const file = logFile({
        edit: editRow(row().submittalRef, row().rev, { remarks: 'Checked on site' }),
      });
      const run = await admin.uploadLogFile(shared.projectId, file);
      expect(run.counts.correctionsResolved).toBe(1);
      const [fixed] = (await viewer.listRowCorrections(shared.projectId, row().id)).items;
      expect(fixed).toMatchObject({ status: 'RESOLVED', resolution: 'AUTO_MATCHED' });
      expect((await viewer.getSubmittal(shared.projectId, row().id)).correctedInApp).toBe(false);
    });

    it('raises a conflict when Excel changed the field, keeps the correction in effect, and lets the TM decide', async () => {
      const created = await tm.createCorrection(shared.projectId, row().id, {
        field: 'remarks',
        value: 'Corrected in the app',
        reason: REASON,
      });
      const run = await admin.uploadLogFile(
        shared.projectId,
        logFile({
          edit: editRow(row().submittalRef, row().rev, { remarks: 'Changed in Excel' }),
        }),
      );
      expect(run.counts.correctionsInConflict).toBe(1);
      // ADR-0024: the history keeps what the files said, not the correction made in the app.
      const { changes } = await viewer.getSubmittalHistory(shared.projectId, row().id);
      const remarks = changes.filter((c) => c.field === 'remarks' && c.rev === row().rev).map((c) => c.newValue);
      expect(remarks[0]).toBe('Changed in Excel');
      expect(remarks).toContain('Checked on site');
      expect(remarks).not.toContain('Corrected in the app');
      const warnings = await admin.listRowWarnings(shared.projectId, {
        syncRunId: run.id,
        code: ['CORRECTION_CONFLICT'],
      });
      expect(warnings.items[0]?.details).toMatchObject({
        field: 'remarks',
        correctionValue: 'Corrected in the app',
      });
      expect((await viewer.getSubmittal(shared.projectId, row().id)).remarks).toBe(
        'Corrected in the app',
      );
      const review = await tm.listCorrections(shared.projectId, { status: ['CONFLICT'] });
      expect(review.items.map((c) => c.id)).toContain(created.id);
      expect(review.items[0]?.conflictExcelValue).toBe('Changed in Excel');
      await expectProblem(
        engineer.listCorrections(shared.projectId, { status: ['CONFLICT'] }),
        403,
        'FORBIDDEN',
      );
      // The same list across projects (the Register on All projects), with the same rule.
      const everywhere = await tm.listPortfolioCorrections({ status: ['CONFLICT'] });
      expect(everywhere.items.find((c) => c.id === created.id)).toMatchObject({ projectId: shared.projectId, sheet: 'MS Log' });
      expect(everywhere.items.find((c) => c.id === created.id)?.rowNumber).toBeGreaterThanOrEqual(10);
      await expectProblem(engineer.listPortfolioCorrections({ status: ['CONFLICT'] }), 403, 'FORBIDDEN');
      await expectProblem(engineer.exportPortfolioCorrections({ status: ['CONFLICT'] }), 403, 'FORBIDDEN');
      await expectProblem(
        tm.createCorrection(shared.projectId, row().id, {
          field: 'remarks',
          value: 'Again',
          reason: REASON,
        }),
        409,
        'CONFLICT',
      );
      await expectProblem(
        engineer.resolveCorrection(shared.projectId, created.id, { decision: 'KEEP_CORRECTION' }),
        403,
        'FORBIDDEN',
      );
      const kept = await tm.resolveCorrection(shared.projectId, created.id, {
        decision: 'KEEP_CORRECTION',
      });
      expect(kept.status).toBe('ACTIVE');
      expect(kept.excelValue).toBe('Changed in Excel');
      expect((await viewer.getSubmittal(shared.projectId, row().id)).remarks).toBe(
        'Corrected in the app',
      );
      await expectProblem(
        tm.resolveCorrection(shared.projectId, created.id, { decision: 'ACCEPT_EXCEL' }),
        409,
        'CONFLICT',
      );
    });

    it('accepts the Excel value when the TM decides so', async () => {
      const run = await admin.uploadLogFile(
        shared.projectId,
        logFile({
          edit: editRow(row().submittalRef, row().rev, {
            remarks: 'Changed again in Excel',
          }),
        }),
      );
      expect(run.counts.correctionsInConflict).toBe(1);
      const [conflict] = (await tm.listCorrections(shared.projectId, { status: ['CONFLICT'] }))
        .items;
      const accepted = await tm.resolveCorrection(shared.projectId, conflict?.id ?? '', {
        decision: 'ACCEPT_EXCEL',
        reason: 'Excel is right.',
      });
      expect(accepted).toMatchObject({ status: 'RESOLVED', resolution: 'ACCEPT_EXCEL' });
      expect((await viewer.getSubmittal(shared.projectId, row().id)).remarks).toBe(
        'Changed again in Excel',
      );
      await admin.uploadLogFile(shared.projectId, logFile());
    });
  });
}
