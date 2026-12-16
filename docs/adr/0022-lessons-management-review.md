# ADR-0022: Management review of lessons learned
- Status: Accepted (owner decision 14 Dec 2026)
- Date: 2026-12-15
- Deciders: product owner; architect

## Context
Only admins wrote lessons learned (D17, D46), so most lessons never reached the app. The owner wants everyone except
viewers to write them, and management to approve each lesson before the company reads it. A lesson people already rely on
must not change without the same approval.

## Decision
1. **Permissions.** `lessons:write` (everyone except viewers) writes; `lessons:approve` (admins) reviews.
2. **States.** `DRAFT` (only the author sees it) → `IN_REVIEW` (author and admins) → `APPROVED` (everyone; locked) or
   `CHANGES_REQUESTED` with a required note; the author edits and submits again. While a lesson waits, nobody edits it.
3. **An approved lesson changes only through a proposed change.** `PUT /lessons/{id}/change` keeps the whole proposed text
   beside the approved one (`change_*` columns), one at a time. An admin approves it (it replaces the text) or returns it
   with a note; its proposer revises it, the proposer or an admin withdraws it. Everyone sees that a change is pending;
   its text goes only to its proposer and admins.
4. **Rules in `packages/domain/src/lesson-review.ts`**, used by the API, the mock API and the UI (its buttons come from
   `lessonActions`).
5. **Visibility is part of the database query** of the list and of the single read, so counts and pages are right and a
   lesson the caller may not see answers 404, never 403. A unit test compares the WHERE clause with `canSeeLesson` over
   every state. `review=waiting` lists what a reviewer must decide.
6. **Two people at once.** Each write reads the lesson, checks the rule and writes in one transaction, only where the
   status, the change status and `updated_at` are still those that were read; otherwise 409 `LESSON_REVIEW_STATE`.
   `updated_at` moves on every write and serves as the version.
7. **Audit** (`audit_log`, no project): `lesson.created`, `updated`, `deleted`, `submitted`, `approved`, `returned` (with
   the note), `change_proposed` and `change_approved` (approved and proposed text), `change_returned`, `change_withdrawn`.
8. **Existing lessons** were written by admins: the migration marks them approved by their author.

## Options considered
- **Row-level security per status**: the policies would repeat the review rules in SQL. Lessons hold no project data, so
  the API applies the visibility; the policy stays "every signed-in user" (ADR-0019). Rejected.
- **A table of lesson versions**: one pending change per lesson is enough, and the audit log keeps the old texts. Rejected.
- **Editing an approved lesson sends it back to review**: the lesson would disappear for everyone meanwhile. Rejected.

## Consequences
- Every answer about lessons depends on the caller: it must not be cached across users.
- An admin may approve their own lesson; the audit log shows it.
- A review names the version the reviewer read (`expectedUpdatedAt`). If the lesson or its proposed change moved on since, the
  answer is 409 and nothing is decided: text is never approved unseen.
- Reviewers are told in the app only (the "Waiting for review" filter with its count): the app sends no e-mail (D62).
