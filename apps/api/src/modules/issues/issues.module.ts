import { Module } from '@nestjs/common';
import { SubmittalsModule } from '../submittals';
import { CreateIssue, ListIssues, UpdateIssue } from './application/issue-use-cases';
import { ListIssueCategories } from './application/issue-categories';
import { IssueSubmittals } from './application/issue-submittals';
import { ISSUE_AUDIT_TRAIL, ISSUE_LINK_STORE, ISSUE_REPOSITORY, ISSUE_UNIT_OF_WORK } from './application/ports';
import { ProjectIssues } from './application/project-issues';
import { IssuesProjectPurge } from './application/project-purge';
import { IssuesController } from './http/issues.controller';
import { PrismaIssueAuditTrail, PrismaIssueUnitOfWork } from './infrastructure/prisma-issue-audit';
import { PrismaIssueLinkStore } from './infrastructure/prisma-issue-link.store';
import { PrismaIssueRepository } from './infrastructure/prisma-issue.repository';
import { PrismaProjectIssues } from './infrastructure/prisma-project-issues';
import { PrismaIssuesProjectPurge } from './infrastructure/prisma-project-purge';

/**
 * Bounded context `issues` (docs/02 §3). Owner: backend-engineer (be-reporting).
 * Area of concern + impact log, managed in the app (no Excel import, Q10), company-wide (D46, ADR-0017 B).
 * Status OPEN | CLOSED | REOPENED with audited close / reopen (D57).
 */
@Module({
  imports: [SubmittalsModule],
  controllers: [IssuesController],
  providers: [
    { provide: ISSUE_REPOSITORY, useClass: PrismaIssueRepository },
    { provide: ISSUE_AUDIT_TRAIL, useClass: PrismaIssueAuditTrail },
    { provide: ISSUE_UNIT_OF_WORK, useClass: PrismaIssueUnitOfWork },
    { provide: ISSUE_LINK_STORE, useClass: PrismaIssueLinkStore },
    IssueSubmittals,
    { provide: IssuesProjectPurge, useClass: PrismaIssuesProjectPurge },
    { provide: ProjectIssues, useClass: PrismaProjectIssues },
    ListIssues,
    ListIssueCategories,
    CreateIssue,
    UpdateIssue,
  ],
  exports: [IssuesProjectPurge, ProjectIssues],
})
export class IssuesModule {}
