-- Owner rule of 21 Dec 2026 for Issues and Lessons learned (company-wide data, D46): every signed-in user reads them and
-- creates them; only an admin edits, changes the status of or deletes an existing issue. A lesson is deleted by an admin,
-- or by its author while it is a draft or returned. Lesson updates stay open to signed-in users at this level: authors
-- edit their own drafts and anyone may propose a change to an approved lesson (stored on its row); the API applies the
-- review rules of packages/domain (ADR-0022). Policies only: no table or column changes.

DROP POLICY "issues_signed_in" ON "issues";
CREATE POLICY "issues_read" ON "issues" FOR SELECT
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
CREATE POLICY "issues_insert" ON "issues" FOR INSERT
  WITH CHECK ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
-- app_is_privileged: an admin, or the system (jobs, project purge).
CREATE POLICY "issues_update" ON "issues" FOR UPDATE
  USING ((SELECT "app_is_privileged"()))
  WITH CHECK ((SELECT "app_is_privileged"()));
CREATE POLICY "issues_delete" ON "issues" FOR DELETE
  USING ((SELECT "app_is_privileged"()));

DROP POLICY "lessons_signed_in" ON "lessons";
CREATE POLICY "lessons_read" ON "lessons" FOR SELECT
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
CREATE POLICY "lessons_insert" ON "lessons" FOR INSERT
  WITH CHECK ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
CREATE POLICY "lessons_update" ON "lessons" FOR UPDATE
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()))
  WITH CHECK ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
CREATE POLICY "lessons_delete" ON "lessons" FOR DELETE
  USING (
    (SELECT "app_is_privileged"())
    OR ((SELECT "app_is_signed_in"()) AND "author_id" = (SELECT "app_user_id"()) AND "status" IN ('DRAFT', 'CHANGES_REQUESTED'))
  );
