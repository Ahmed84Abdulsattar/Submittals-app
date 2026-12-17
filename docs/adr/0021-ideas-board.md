# ADR-0021: Ideas board
- Status: **Withdrawn on 16 Dec 2026** (product owner: the page is not needed). The page, its endpoints, permissions and
  tables are removed (migration `20261221100000_remove_ideas_board`); entries `idea.*` stay in the append-only audit log.
  Accepted from 14 to 16 Dec 2026; the text below is history.
- Date: 2026-12-15
- Deciders: product owner; architect

## Context
The owner wants a place where site and office teams suggest improvements, see what others think of them, and get an
answer from management. It is not project data: an idea concerns the company, like a lesson learned (ADR-0017 B). Nothing
comes from or goes to Excel.

## Decision
1. **Company-wide.** `/ideas` has no project in the path, body or answer. Everyone who signs in reads (`projects:read`).
2. **Permissions.** `ideas:write` (everyone except viewers): post, comment, vote. `ideas:review` (admins): set the status.
3. **Rules in `packages/domain/src/idea-rules.ts`**, used by the API and the mock API. The author edits or deletes an idea
   while it is `NEW`; afterwards the text is locked (`IDEA_LOCKED`, 409) so that people do not vote for or approve a text
   that changes later. An admin deletes any idea but does not edit another person's text (`IDEA_NOT_YOURS`, 403). A comment
   is deleted by its author or an admin and is never edited.
4. **Status.** `NEW`, `UNDER_REVIEW`, `ACCEPTED`, `DONE`, `REJECTED`; an admin may set any of them at any time, with an
   optional note shown on the idea. A change without a note clears the previous note. Setting `NEW` again unlocks the text.
5. **One vote per user**, on or off: the primary key of `idea_votes` is (idea, user); `PUT` and `DELETE /vote` are
   idempotent. Row-level security lets a user insert and delete only their own vote, and the runtime role has no UPDATE on
   the table (insert with "do nothing on conflict", never an upsert).
6. **Writes of one idea run one after the other**: each takes a row lock on the idea, so an edit cannot land after the
   status change that locks it.
7. **List.** Most votes first (ties: newest, then id), or newest; status filter and title search; paged in the database.
   The answer carries `votedByMe`, `canEdit` and `canDelete`, so the UI never derives who may do what.
8. **Audit** (`audit_log`, no project): `idea.created`, `idea.updated`, `idea.status_changed`, `idea.deleted`,
   `idea.comment_deleted`, with the old and new text. Votes and new comments are not audited.

## Options considered
- **A status on lessons learned instead of a new module**: a lesson records what happened, an idea proposes something; the
  fields, the review and the votes differ. Rejected.
- **A stored vote counter on `ideas`**: faster to sort, but it can drift and makes every vote update the idea. The board is
  small; the count comes from the votes. Revisit if the list becomes slow.
- **Anonymous ideas or votes, threads, notifications by e-mail**: not asked for (the app sends no e-mail, D62). Rejected.

## Consequences
- New module `ideas` (docs/02 §3), depending on `identity` only, and a new web feature and route `/ideas`.
- Deleting an idea removes its comments and votes; the audit entry keeps the idea's text and status, not the comments.
- Deleting a project does not touch ideas.
