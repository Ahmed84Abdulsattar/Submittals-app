import { describe, expect, it } from 'vitest';
import { CreateCommentSchema, commentQueryFromParams, commentQueryToParams } from './collaboration';
import { MAX_ID_LIST, MAX_SHORT_TEXT } from './common';
import { IssueCreateSchema } from './issue';
import { ProjectMembersSchema } from './project';
import { CreateCorrectionSchema, ResolveCorrectionSchema } from './correction';
import { FileActionPreviewSchema } from './files';
import { ProblemDetailsSchema } from './problem';
import { ChangePasswordSchema, CreateUserSchema } from './user';
import { RecloseSnapshotSchema } from './snapshot';
import { UploadAnalysisSchema } from './import-flow';
import { ROLE_PERMISSIONS } from './reference';

describe('write schemas', () => {
  it('requires a reason of at least 10 characters for a correction', () => {
    expect(
      CreateCorrectionSchema.safeParse({ field: 'dateReturned', value: '2026-05-01' }).success,
    ).toBe(false);
    expect(
      CreateCorrectionSchema.safeParse({
        field: 'dateReturned',
        value: '2026-05-01',
        reason: 'typo',
      }).success,
    ).toBe(false);
    const ok = { field: 'dateReturned', value: null, reason: 'Date was typed in the wrong year.' };
    expect(CreateCorrectionSchema.safeParse(ok).success).toBe(true);
  });

  it('does not let a correction carry the author or time (they come from the session)', () => {
    const body = { field: 'remarks', value: 'x', reason: 'A long enough reason.', createdBy: 'me' };
    expect(CreateCorrectionSchema.safeParse(body).success).toBe(false);
  });

  it('accepts only the two conflict decisions', () => {
    expect(ResolveCorrectionSchema.safeParse({ decision: 'KEEP_CORRECTION' }).success).toBe(true);
    expect(
      ResolveCorrectionSchema.safeParse({ decision: 'ACCEPT_EXCEL', reason: 'Excel is right.' })
        .success,
    ).toBe(true);
    expect(ResolveCorrectionSchema.safeParse({ decision: 'DELETE' }).success).toBe(false);
  });

  it('needs a reason to re-close a month', () => {
    expect(RecloseSnapshotSchema.safeParse({}).success).toBe(false);
    expect(RecloseSnapshotSchema.safeParse({ reason: 'late fix' }).success).toBe(false);
    expect(
      RecloseSnapshotSchema.safeParse({ reason: 'Late correction by the consultant.' }).success,
    ).toBe(true);
  });
});

describe('problem details', () => {
  it('knows the codes added for corrections and sync', () => {
    for (const code of [
      'LOG_EDITS_DISABLED',
      'FIELD_NOT_CORRECTABLE',
      'SYNC_IN_PROGRESS',
      'METHOD_NOT_ALLOWED',
      'SERVICE_BUSY',
    ]) {
      const body = { type: 'about:blank', title: 't', status: 403, code };
      expect(ProblemDetailsSchema.safeParse(body).success).toBe(true);
    }
  });
});

describe('users and sign-in (ADR-0013)', () => {
  it('bounds the change-password body; the password rule itself is checked by the server (D61, 422)', () => {
    const base = { currentPassword: 'old', newPassword: 'short' };
    expect(ChangePasswordSchema.safeParse(base).success).toBe(true);
    expect(ChangePasswordSchema.safeParse({ ...base, newPassword: '' }).success).toBe(false);
    expect(ChangePasswordSchema.safeParse({ ...base, newPassword: 'x'.repeat(201) }).success).toBe(false);
    expect(ChangePasswordSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
    const create = { email: 'a@innovogroup.com', name: 'A', role: 'VIEWER' };
    expect(CreateUserSchema.parse(create).projectIds).toEqual([]);
    expect(CreateUserSchema.safeParse({ ...create, password: 'x' }).success).toBe(false);
    expect(CreateUserSchema.safeParse({ ...create, email: 'not-an-email' }).success).toBe(false);
  });

  it('knows the sign-in problem codes', () => {
    for (const code of ['EMAIL_DOMAIN_NOT_ALLOWED', 'EMAIL_TAKEN', 'INVALID_CREDENTIALS']) {
      expect(
        ProblemDetailsSchema.safeParse({ type: 'x', title: 't', status: 400, code }).success,
      ).toBe(true);
    }
    const locked = { type: 'x', title: 't', status: 423, code: 'ACCOUNT_LOCKED' };
    expect(ProblemDetailsSchema.safeParse(locked).success).toBe(true);
  });
});

describe('size limits (security review M2)', () => {
  const issue = { type: 'CONCERN', title: 'x', status: 'OPEN' };

  it('bounds issue strings and arrays', () => {
    expect(IssueCreateSchema.safeParse(issue).success).toBe(true);
    const long = 'x'.repeat(MAX_SHORT_TEXT + 1);
    expect(IssueCreateSchema.safeParse({ ...issue, title: long }).success).toBe(false);
    expect(IssueCreateSchema.safeParse({ ...issue, suggestion: 'x'.repeat(2001) }).success).toBe(
      false,
    );
    const codes = Array.from({ length: 51 }, (_, i) => `B${i}`);
    expect(IssueCreateSchema.safeParse({ ...issue, buildingCodes: codes }).success).toBe(false);
  });

  it('reads the page of a comment list from the URL and refuses anything else', () => {
    const read = (text: string) => commentQueryFromParams(new URLSearchParams(text));
    expect(read('').data).toEqual({});
    expect(read('page=2&pageSize=50').data).toEqual({ page: 2, pageSize: 50 });
    expect(commentQueryToParams({ page: 3 }).toString()).toBe('page=3');
    for (const bad of ['page=0', 'pageSize=201', 'page=x', 'sort=-createdAt']) expect(read(bad).success, bad).toBe(false);
  });

  it('bounds corrections, comments and id lists', () => {
    const base = { field: 'remarks', value: 'ok', reason: 'A long enough reason.' };
    expect(CreateCorrectionSchema.safeParse({ ...base, value: 'x'.repeat(2001) }).success).toBe(
      false,
    );
    expect(CreateCorrectionSchema.safeParse({ ...base, field: 'f'.repeat(61) }).success).toBe(
      false,
    );
    expect(CreateCommentSchema.safeParse({ body: 'x'.repeat(2001) }).success).toBe(false);
    const ids = Array.from({ length: MAX_ID_LIST + 1 }, (_, i) => `u${i}`);
    expect(ProjectMembersSchema.safeParse({ userIds: ids }).success).toBe(false);
    expect(ProjectMembersSchema.safeParse({ userIds: ['u1'] }).success).toBe(true);
  });
});

describe('file action preview (import area section 1)', () => {
  const preview = {
    action: 'DELETE',
    allowed: true,
    reason: null,
    consequence: 'The file and its 71 submittals will be deleted for good.',
    willUse: null,
    logBecomesEmpty: true,
    submittalsAffected: 71,
    commentsAffected: 3,
    correctionsAffected: 1,
    attachmentsAffected: 2,
    permanent: true,
  };

  it('says how many comments, corrections and attachments a delete removes', () => {
    expect(FileActionPreviewSchema.parse(preview)).toMatchObject({ commentsAffected: 3 });
    const missing: Record<string, unknown> = { ...preview };
    delete missing['attachmentsAffected'];
    expect(FileActionPreviewSchema.safeParse(missing).success).toBe(false);
    expect(FileActionPreviewSchema.safeParse({ ...preview, commentsAffected: -1 }).success).toBe(
      false,
    );
  });
});

describe('import refusals', () => {
  it('requires the human reason of a REFUSED analysis', () => {
    const refused = {
      outcome: 'REFUSED',
      fileName: 'x.xlsx',
      code: 'NOT_XLSX',
      project: null,
      logType: null,
    };
    expect(UploadAnalysisSchema.safeParse({ ...refused, message: ' ' }).success).toBe(false);
    expect(
      UploadAnalysisSchema.safeParse({ ...refused, message: 'Not an .xlsx workbook.' }).success,
    ).toBe(true);
  });

  it('lets only an admin delete a project', () => {
    expect(ROLE_PERMISSIONS.ADMIN).toContain('projects:delete');
    for (const role of ['TECHNICAL_MANAGER', 'ENGINEER', 'VIEWER'] as const)
      expect(ROLE_PERMISSIONS[role]).not.toContain('projects:delete');
  });
});
