import { Module } from '@nestjs/common';
import { SubmittalsModule } from '../submittals';
import { ListSubcontractors, SUBCONTRACTOR_SOURCE } from './application/list-subcontractors';
import { ListSubcontractorMerges, MergeSubcontractors, UndoMerge } from './application/merge-use-cases';
import { SUBCONTRACTOR_MERGES, SUBCONTRACTOR_MERGE_AUDIT, SUBCONTRACTOR_UNIT_OF_WORK } from './application/ports';
import { SubcontractorMergesController } from './http/subcontractor-merges.controller';
import { PrismaSubcontractorMergeAudit, PrismaSubcontractorUnitOfWork } from './infrastructure/prisma-subcontractor-audit';
import { PrismaSubcontractorMergeRepository } from './infrastructure/prisma-subcontractor-merge.repository';
import { SubmittalNamesSource } from './infrastructure/submittal-names.source';

/**
 * Bounded context `subcontractors` (docs/02 §3). Owner: backend-engineer (be-reporting).
 * Subcontractor names as they appear in the logs (filter values), exposed as `ListSubcontractors`, and the names an admin
 * merged by hand (ADR-0015 A2). `projects` reads the merged names into the rule settings, so every figure follows them.
 */
@Module({
  imports: [SubmittalsModule],
  controllers: [SubcontractorMergesController],
  providers: [
    { provide: SUBCONTRACTOR_SOURCE, useClass: SubmittalNamesSource },
    { provide: SUBCONTRACTOR_MERGES, useClass: PrismaSubcontractorMergeRepository },
    { provide: SUBCONTRACTOR_MERGE_AUDIT, useClass: PrismaSubcontractorMergeAudit },
    { provide: SUBCONTRACTOR_UNIT_OF_WORK, useClass: PrismaSubcontractorUnitOfWork },
    ListSubcontractors,
    ListSubcontractorMerges,
    MergeSubcontractors,
    UndoMerge,
  ],
  exports: [ListSubcontractors],
})
export class SubcontractorsModule {}
