import { Module } from '@nestjs/common';
import { SubmittalsModule } from '../submittals';
import { ListSubcontractors, SUBCONTRACTOR_SOURCE } from './application/list-subcontractors';
import { SubmittalNamesSource } from './infrastructure/submittal-names.source';

/**
 * Bounded context `subcontractors` (docs/02 §3). Owner: backend-engineer (be-reporting).
 * Subcontractor names as they appear in the logs (filter values); exposes `ListSubcontractors` to other modules.
 */
@Module({
  imports: [SubmittalsModule],
  providers: [{ provide: SUBCONTRACTOR_SOURCE, useClass: SubmittalNamesSource }, ListSubcontractors],
  exports: [ListSubcontractors],
})
export class SubcontractorsModule {}
