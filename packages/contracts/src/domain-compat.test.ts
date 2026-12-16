import type * as domain from '@innovo/domain';
import { describe, expectTypeOf, it } from 'vitest';
import type * as contracts from './index';

/**
 * Compile-time check (run by `tsc`): every contract type can be used where the matching domain type is
 * expected, so the mock and the backend can pass domain inputs and results straight through.
 */
describe('contracts stay compatible with @innovo/domain', () => {
  it('vocabulary', () => {
    expectTypeOf<contracts.LogType>().toEqualTypeOf<domain.LogType>();
    expectTypeOf<contracts.RevisionState>().toEqualTypeOf<domain.RevisionState>();
    expectTypeOf<contracts.Status>().toEqualTypeOf<domain.Status>();
    expectTypeOf<contracts.ConsultantCode>().toEqualTypeOf<domain.ConsultantCode>();
    expectTypeOf<contracts.StatusGroup>().toEqualTypeOf<domain.KpiCategory>();
    expectTypeOf<contracts.RowSource>().toEqualTypeOf<domain.RowSource>();
    expectTypeOf<contracts.OverdueSource>().toEqualTypeOf<domain.OverdueSource>();
    expectTypeOf<contracts.RowWarningCode>().toEqualTypeOf<domain.RowWarningCode>();
    expectTypeOf<contracts.IssueStatus>().toEqualTypeOf<domain.IssueStatus>();
    expectTypeOf<contracts.LookAhead>().toEqualTypeOf<domain.LookAhead>();
    expectTypeOf<contracts.DataCheckId>().toEqualTypeOf<domain.DataCheckId>();
    expectTypeOf<contracts.UpdateGroupId>().toEqualTypeOf<domain.UpdateGroupId>();
    expectTypeOf<contracts.UpdatePeriod>().toEqualTypeOf<domain.UpdatePeriod>();
  });

  it('project settings and status codes', () => {
    expectTypeOf<contracts.StatusCodeDefinition>().toExtend<domain.StatusCodeDefinition>();
    expectTypeOf<
      contracts.ReferenceLists['disciplines'][number]
    >().toExtend<domain.DisciplineDefinition>();
    expectTypeOf<
      contracts.ReferenceLists['categories'][number]
    >().toExtend<domain.CategoryDefinition>();
    expectTypeOf<
      contracts.ReferenceLists['materialItems'][number]
    >().toExtend<domain.MaterialItemDefinition>();
    expectTypeOf<contracts.ReferenceLists['locations']>().toExtend<domain.LocationLists>();
  });

  it('kpi shapes', () => {
    expectTypeOf<contracts.KpiTiles>().toExtend<domain.KpiTiles>();
    expectTypeOf<contracts.RateBases>().toExtend<domain.RateBases>();
    expectTypeOf<contracts.RejectionVsTarget>().toExtend<domain.RejectionVsTarget>();
    expectTypeOf<contracts.StatusShare>().toExtend<domain.StatusShare>();
    expectTypeOf<contracts.BreakdownBar>().toExtend<domain.BreakdownBar>();
    expectTypeOf<contracts.StatusByGroupRow>().toExtend<domain.StatusByGroupRow>();
    expectTypeOf<contracts.SubcontractorKpis>().toExtend<domain.SubcontractorKpis>();
    expectTypeOf<contracts.MonthlyProgress>().toExtend<domain.MonthlyProgress>();
    expectTypeOf<contracts.KpiSummary>().toExtend<domain.KpiSummary>();
  });

  it('subcontractor drill-down (ADR-0015 C)', () => {
    expectTypeOf<contracts.SubcontractorDirectoryEntry>().toExtend<domain.SubcontractorDirectoryEntry>();
    expectTypeOf<contracts.SubcontractorProfile>().toExtend<domain.SubcontractorProfile>();
    expectTypeOf<contracts.SubcontractorPerformance>().toExtend<domain.SubcontractorPerformance>();
    expectTypeOf<contracts.SubcontractorLogs>().toExtend<domain.SubcontractorLogs>();
  });

  it('packages and issue categories (ADR-0023)', () => {
    expectTypeOf<Pick<contracts.PackageBreakdown, 'hasPackages' | 'packages' | 'totals'>>().toExtend<domain.PackageBreakdown>();
    expectTypeOf<contracts.IssueCategoryGroup>().toEqualTypeOf<{ -readonly [K in keyof domain.IssueCategoryGroup]: domain.IssueCategoryGroup[K] }>();
  });

  it('corrections', () => {
    expectTypeOf<contracts.CorrectionStatus>().toEqualTypeOf<domain.CorrectionStatus>();
    expectTypeOf<contracts.CorrectionResolution>().toEqualTypeOf<domain.CorrectionResolution>();
    expectTypeOf<contracts.CorrectionValue>().toEqualTypeOf<domain.FieldValue>();
  });

  it('snapshot figures', () => {
    expectTypeOf<contracts.MonthEndSnapshot['kpis']>().toExtend<domain.MonthEndSnapshot['kpis']>();
    expectTypeOf<
      contracts.MonthEndSnapshot['monthlyProgress']
    >().toExtend<domain.MonthlyProgress>();
    expectTypeOf<contracts.SnapshotTrigger>().toEqualTypeOf<domain.MonthCloseTrigger>();
  });
});
