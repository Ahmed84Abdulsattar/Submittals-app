import { CreateCommentSchema, MAX_ATTACHMENT_BYTES, type Attachment } from '@innovo/contracts';
import { checkFileContent, type ContentRefusal } from '@innovo/domain';
import { http, HttpResponse } from 'msw/http';
import { can, userRef } from '../auth';
import { ALLOWED_EXTENSIONS, contentTypeOf, downloadResponse, safeFileName } from '../download';
import { created, formFile, param, readBody, readForm, type HandlerContext } from '../context';
import { paginate } from '../model/filters';
import { omit } from '../omit';
import { MockProblem, forbidden, notFound } from '../problem';
import type { StoredAttachment } from '../stored';

const downloadUrl = (projectId: string, submittalId: string, id: string): string =>
  `/api/projects/${projectId}/submittals/${submittalId}/attachments/${id}`;

const toAttachment = (stored: StoredAttachment): Attachment => omit(stored, 'projectId');

const ALLOWED_TYPES = new Set(Object.values(ALLOWED_EXTENSIONS));

const REFUSALS: Readonly<Record<ContentRefusal, string>> = {
  CONTENT_MISMATCH: 'its content does not match the file type of its name',
  MACRO_ENABLED: 'it contains macros (a VBA project); save it without macros as .docx or .xlsx',
  TEXT_NOT_PLAIN: 'it is not plain UTF-8 text',
};

/**
 * The content type the attachment is stored with: from the file extension, never from the client, and the bytes must
 * be that type (415 for a disguised file, a macro-enabled Office file or text that is not UTF-8), as the API.
 */
function checkedContentType(file: File, bytes: Uint8Array): string {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new MockProblem('VALIDATION_FAILED', 'The file is too large.', [
      { path: 'file', message: 'Larger than 10 MB.' },
    ]);
  }
  const type = contentTypeOf(file.name);
  if (type === undefined || (file.type !== '' && !ALLOWED_TYPES.has(file.type))) {
    throw new MockProblem('VALIDATION_FAILED', 'This file type is not allowed.', [
      { path: 'file', message: `"${file.name}" is not an allowed file type.` },
    ]);
  }
  const refusal = checkFileContent(type, bytes);
  if (refusal !== null) {
    const message = `"${file.name}" is not accepted: ${REFUSALS[refusal]}.`;
    throw new MockProblem('UNSUPPORTED_MEDIA_TYPE', message, [
      { path: 'file', message, code: refusal },
    ]);
  }
  return type;
}

const base = '*/api/projects/:projectId/submittals/:submittalId';

async function rowExists(
  ctx: HandlerContext,
  projectId: string,
  submittalId: string,
): Promise<void> {
  if (!(await ctx.db.all(projectId, 'rows')).some((r) => r.id === submittalId))
    throw notFound(`Submittal "${submittalId}"`);
}

const getProjectsByProjectIdSubmittalsBySubmittalIdComments = (ctx: HandlerContext) =>
  http.get(`${base}/comments`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'comments:read');
      const submittalId = param(params, 'submittalId');
      await rowExists(ctx, project.id, submittalId);
      const mine = (await ctx.db.all(project.id, 'comments')).filter(
        (c) => c.submittalId === submittalId,
      );
      const ordered = mine
        .map((c) => omit(c, 'projectId'))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return HttpResponse.json(paginate(ordered, 1, 200));
    }),
  );

const postProjectsByProjectIdSubmittalsBySubmittalIdComments = (ctx: HandlerContext) =>
  http.post(`${base}/comments`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(
        request,
        param(params, 'projectId'),
        'comments:write',
      );
      const submittalId = param(params, 'submittalId');
      const input = await readBody(request, CreateCommentSchema);
      await rowExists(ctx, project.id, submittalId);
      const comment = {
        id: ctx.newId(),
        submittalId,
        author: userRef(user),
        body: input.body,
        createdAt: ctx.nowIso(),
      };
      await ctx.db.save(project.id, 'comments', [
        ...(await ctx.db.all(project.id, 'comments')),
        { ...comment, projectId: project.id },
      ]);
      return created(comment);
    }),
  );

const getProjectsByProjectIdSubmittalsBySubmittalIdAttachments = (ctx: HandlerContext) =>
  http.get(`${base}/attachments`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'attachments:read');
      const submittalId = param(params, 'submittalId');
      await rowExists(ctx, project.id, submittalId);
      const mine = (await ctx.db.all(project.id, 'attachments')).filter(
        (a) => a.submittalId === submittalId,
      );
      return HttpResponse.json({ items: mine.map(toAttachment) });
    }),
  );

const postProjectsByProjectIdSubmittalsBySubmittalIdAttachments = (ctx: HandlerContext) =>
  http.post(`${base}/attachments`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(
        request,
        param(params, 'projectId'),
        'attachments:write',
      );
      const submittalId = param(params, 'submittalId');
      await rowExists(ctx, project.id, submittalId);
      const file = formFile(await readForm(request));
      const bytes = new Uint8Array(await file.arrayBuffer());
      const contentType = checkedContentType(file, bytes);
      const id = ctx.newId();
      const stored: StoredAttachment = {
        id,
        projectId: project.id,
        submittalId,
        fileName: safeFileName(file.name),
        contentType,
        sizeBytes: file.size,
        uploadedBy: userRef(user),
        createdAt: ctx.nowIso(),
        downloadUrl: downloadUrl(project.id, submittalId, id),
      };
      await ctx.db.putBlob(`attachment:${id}`, bytes);
      await ctx.db.save(project.id, 'attachments', [
        ...(await ctx.db.all(project.id, 'attachments')),
        stored,
      ]);
      return created(toAttachment(stored));
    }),
  );

const getProjectsByProjectIdSubmittalsBySubmittalIdAttachmentsByAttachmentId = (
  ctx: HandlerContext,
) =>
  http.get(`${base}/attachments/:attachmentId`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'attachments:read');
      const id = param(params, 'attachmentId');
      const meta = (await ctx.db.all(project.id, 'attachments')).find(
        (a) => a.id === id && a.submittalId === param(params, 'submittalId'),
      );
      const bytes = await ctx.db.blob(`attachment:${id}`);
      if (meta === undefined || bytes === null) throw notFound(`Attachment "${id}"`);
      return downloadResponse(bytes, meta.contentType, meta.fileName);
    }),
  );

const deleteProjectsByProjectIdSubmittalsBySubmittalIdAttachmentsByAttachmentId = (
  ctx: HandlerContext,
) =>
  http.delete(`${base}/attachments/:attachmentId`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(
        request,
        param(params, 'projectId'),
        'attachments:write',
      );
      const id = param(params, 'attachmentId');
      const all = await ctx.db.all(project.id, 'attachments');
      const found = all.find((a) => a.id === id && a.submittalId === param(params, 'submittalId'));
      if (found === undefined) throw notFound(`Attachment "${id}"`);
      if (
        found.uploadedBy.id !== user.id &&
        user.role !== 'ADMIN' &&
        !can(user, 'submittal:correct')
      )
        throw forbidden(
          'Only the uploader, a Technical Manager or an admin can delete an attachment.',
        );
      await ctx.db.save(
        project.id,
        'attachments',
        all.filter((a) => a.id !== id),
      );
      await ctx.db.deleteBlob(`attachment:${id}`);
      return new HttpResponse(null, { status: 204 });
    }),
  );

export function collaborationHandlers(ctx: HandlerContext) {
  return [
    getProjectsByProjectIdSubmittalsBySubmittalIdComments(ctx),
    postProjectsByProjectIdSubmittalsBySubmittalIdComments(ctx),
    getProjectsByProjectIdSubmittalsBySubmittalIdAttachments(ctx),
    postProjectsByProjectIdSubmittalsBySubmittalIdAttachments(ctx),
    getProjectsByProjectIdSubmittalsBySubmittalIdAttachmentsByAttachmentId(ctx),
    deleteProjectsByProjectIdSubmittalsBySubmittalIdAttachmentsByAttachmentId(ctx),
  ];
}
