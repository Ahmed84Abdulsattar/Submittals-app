import { Module } from '@nestjs/common';
import { CreateIssue, ListIssues, UpdateIssue } from './application/issue-use-cases';
import { ISSUE_AUDIT_TRAIL, ISSUE_REPOSITORY, ISSUE_UNIT_OF_WORK } from './application/ports';
import { IssuesProjectPurge } from './application/project-purge';
import { IssuesController } from './http/issues.controller';
import { PrismaIssueAuditTrail, PrismaIssueUnitOfWork } from './infrastructure/prisma-issue-audit';
import { PrismaIssueRepository } from './infrastructure/prisma-issue.repository';
import { PrismaIssuesProjectPurge } from './infrastructure/prisma-project-purge';

/**
 * Bounded context `issues` (docs/02 §3). Owner: backend-engineer (be-reporting).
 * Area of concern + impact log, managed in the app (no Excel import, Q10), company-wide (D46, ADR-0017 B).
 * Status OPEN | CLOSED | REOPENED with audited close / reopen (D57).
 */
@Module({
  controllers: [IssuesController],
  providers: [
    { provide: ISSUE_REPOSITORY, useClass: PrismaIssueRepository },
    { provide: ISSUE_AUDIT_TRAIL, useClass: PrismaIssueAuditTrail },
    { provide: ISSUE_UNIT_OF_WORK, useClass: PrismaIssueUnitOfWork },
    { provide: IssuesProjectPurge, useClass: PrismaIssuesProjectPurge },
    ListIssues,
    CreateIssue,
    UpdateIssue,
  ],
  exports: [IssuesProjectPurge],
})
export class IssuesModule {}
