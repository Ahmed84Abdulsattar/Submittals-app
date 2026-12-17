import type { Submittal } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { expectProblem, MS, type Clients, type Shared } from './helpers';
import { describeReconciliation } from './reconciliation-tests';
import type { ContractTarget } from './target';

const REASON = 'The consultant stamp was read from the wrong transmittal.';

/** Technical Manager corrections (ADR-0012): permission, kill switch, effective values, reconciliation on sync. */
export function describeCorrections(
  clients: Clients,
  target: ContractTarget,
  shared: Shared,
): void {
  const { admin, tm, engineer, viewer } = clients;
  const find = async (predicate: (s: Submittal) => boolean): Promise<Submittal> => {
    const row = (
      await viewer.listSubmittals(shared.projectId, { logType: 'MS', pageSize: 200 })
    ).items.find(predicate);
    if (row === undefined) throw new Error('fixture row not found');
    return row;
  };
  let underReview: Submittal;

  describe('who may correct and what', () => {
    it('refuses everyone but the Technical Manager with 403 FORBIDDEN', async () => {
      underReview = await find((s) => s.status === 'UR');
      const input = { field: 'consultantCode', value: 'A', reason: REASON };
      await expectProblem(
        engineer.createCorrection(shared.projectId, underReview.id, input),
        403,
        'FORBIDDEN',
      );
      await expectProblem(
        admin.createCorrection(shared.projectId, underReview.id, input),
        403,
        'FORBIDDEN',
      );
      await expectProblem(
        viewer.createCorrection(shared.projectId, underReview.id, input),
        403,
        'FORBIDDEN',
      );
    });

    it('requires a reason', async () => {
      await expectProblem(
        tm.createCorrection(shared.projectId, underReview.id, {
          field: 'remarks',
          value: 'x',
          reason: '',
        }),
        400,
        'VALIDATION_FAILED',
      );
      await expectProblem(
        tm.createCorrection(shared.projectId, underReview.id, {
          field: 'remarks',
          value: 'x',
          reason: 'short',
        }),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('refuses identity and calculated fields with 400 FIELD_NOT_CORRECTABLE', async () => {
      for (const field of [
        'submittalRef',
        'rev',
        'status',
        'revisionState',
        'dueDate',
        'discipline',
      ]) {
        await expectProblem(
          tm.createCorrection(shared.projectId, underReview.id, {
            field,
            value: 'x',
            reason: REASON,
          }),
          400,
          'FIELD_NOT_CORRECTABLE',
        );
      }
      const config = await tm.getAppConfig();
      expect(config.correctableFields.MS).toContain('overdueDays');
      expect(config.correctableFields.MS).not.toContain('status');
      expect(config.correctableFields.MS).not.toContain('submittalRef');
    });

    it('refuses a value that does not fit the field', async () => {
      await expectProblem(
        tm.createCorrection(shared.projectId, underReview.id, {
          field: 'dateReturned',
          value: 'yesterday',
          reason: REASON,
        }),
        400,
        'VALIDATION_FAILED',
      );
    });
  });

  describe('the two review dates', () => {
    it('refuses a date returned before the date submitted (400 RETURNED_BEFORE_SUBMITTED)', async () => {
      const row = await find((s) => s.status === 'UR' && s.dateSubmitted !== null);
      const correct = (field: string, value: string) =>
        tm.createCorrection(shared.projectId, row.id, { field, value, reason: REASON });
      await expectProblem(
        correct('dateReturned', '2000-01-01'),
        400,
        'VALIDATION_FAILED',
        'RETURNED_BEFORE_SUBMITTED',
      );
      expect(await viewer.getSubmittal(shared.projectId, row.id)).toMatchObject({
        dateReturned: null,
        correctedInApp: row.correctedInApp,
      });
    });
  });

  describe('effective values', () => {
    it('applies the correction to the row, the status and the KPIs, and keeps the Excel value in the audit trail', async () => {
      const before = await tm.getKpis(shared.projectId, MS);
      const correction = await tm.createCorrection(shared.projectId, underReview.id, {
        field: 'consultantCode',
        value: 'A',
        reason: REASON,
      });
      expect(correction).toMatchObject({
        status: 'ACTIVE',
        field: 'consultantCode',
        correctedValue: 'A',
        excelValue: null,
        reason: REASON,
      });
      expect(correction.createdBy.id).toBeTruthy();
      const row = await viewer.getSubmittal(shared.projectId, underReview.id);
      expect(row.consultantCode).toBe('A');
      expect(row.status).toBe('A');
      expect(row.correctedInApp).toBe(true);
      expect(row.corrections[0]).toMatchObject({
        field: 'consultantCode',
        excelValue: null,
        correctedValue: 'A',
        status: 'ACTIVE',
      });
      const after = await viewer.getKpis(shared.projectId, MS);
      expect(after.tiles.approved.count).toBe(before.tiles.approved.count + 1);
      expect(after.tiles.underReview.count).toBe(before.tiles.underReview.count - 1);
      const trail = await viewer.listRowCorrections(shared.projectId, underReview.id);
      expect(trail.items.map((c) => c.id)).toContain(correction.id);
    });

    it('withdraws a correction and uses the Excel value again', async () => {
      const [active] = (await tm.listRowCorrections(shared.projectId, underReview.id)).items;
      await expectProblem(
        tm.withdrawCorrection(shared.projectId, active?.id ?? '', { reason: 'short' }),
        400,
        'VALIDATION_FAILED',
      );
      const withdrawn = await tm.withdrawCorrection(shared.projectId, active?.id ?? '', {
        reason: 'Wrong row, withdrawing this.',
      });
      expect(withdrawn.status).toBe('WITHDRAWN');
      const row = await viewer.getSubmittal(shared.projectId, underReview.id);
      expect(row.status).toBe('UR');
      expect(row.correctedInApp).toBe(false);
      expect((await tm.getKpis(shared.projectId, MS)).tiles.approved.count).toBe(
        target.expected.kpis.approved,
      );
    });
  });

  describeReconciliation(clients, target, shared, () => underReview);
}
