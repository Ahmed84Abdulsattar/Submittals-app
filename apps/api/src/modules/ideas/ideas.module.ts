import { Module } from '@nestjs/common';
import { AddIdeaComment, DeleteIdeaComment, ListIdeaComments, VoteForIdea } from './application/idea-participation';
import { ChangeIdea, DeleteIdea, GetIdea, ListIdeas, PostIdea, ReviewIdea } from './application/idea-use-cases';
import { IDEA_AUDIT, IDEA_COMMENT_REPOSITORY, IDEA_REPOSITORY, IDEA_UNIT_OF_WORK } from './application/ports';
import { IdeaParticipationController } from './http/idea-participation.controller';
import { IdeasController } from './http/ideas.controller';
import { PrismaIdeaAuditTrail, PrismaIdeaUnitOfWork } from './infrastructure/prisma-idea-audit';
import { PrismaIdeaCommentRepository } from './infrastructure/prisma-idea-comment.repository';
import { PrismaIdeaRepository } from './infrastructure/prisma-idea.repository';

/**
 * Bounded context `ideas` (docs/02 §3, ADR-0021): the company-wide Ideas board. Everyone except viewers posts, comments
 * and votes (`ideas:write`); admins set the status (`ideas:review`); every signed-in user reads.
 */
@Module({
  controllers: [IdeasController, IdeaParticipationController],
  providers: [
    { provide: IDEA_REPOSITORY, useClass: PrismaIdeaRepository },
    { provide: IDEA_COMMENT_REPOSITORY, useClass: PrismaIdeaCommentRepository },
    { provide: IDEA_AUDIT, useClass: PrismaIdeaAuditTrail },
    { provide: IDEA_UNIT_OF_WORK, useClass: PrismaIdeaUnitOfWork },
    ListIdeas,
    GetIdea,
    PostIdea,
    ChangeIdea,
    ReviewIdea,
    DeleteIdea,
    VoteForIdea,
    ListIdeaComments,
    AddIdeaComment,
    DeleteIdeaComment,
  ],
})
export class IdeasModule {}
