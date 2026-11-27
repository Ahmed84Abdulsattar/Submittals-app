import {
  ProjectImageFocalSchema,
  ProjectImageQuerySchema,
  type ProjectImageSize,
} from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { param, readBody, readForm, type HandlerContext } from '../context';
import {
  imageBlobKey,
  missingFile,
  noImage,
  projectImageOf,
  refocusProjectImage,
  removeProjectImage,
  storeProjectImage,
} from '../model/project-image';
import { MockProblem, fieldProblems } from '../problem';
import type { StoredProject } from '../stored';

/** The project photo routes (D43, contracts project-image.ts): admins change it, project members read the bytes. */

const PATH = '*/api/projects/:projectId/image';

function imageQuery(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = ProjectImageQuerySchema.safeParse(params);
  if (!parsed.success)
    throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(parsed.error));
  return parsed.data;
}

const etagMatches = (header: string | null, etag: string): boolean =>
  header !== null &&
  header.split(',').some((tag) => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === etag);

/** The bytes of one rendition with the caching rules of the API: ETag, 304, immutable only for the current `v`. */
async function imageResponse(
  ctx: HandlerContext,
  request: Request,
  project: StoredProject,
  query: { size: ProjectImageSize; v?: string | undefined },
): Promise<Response> {
  const image = project.image;
  if (image === undefined || image === null) throw noImage();
  const bytes = await ctx.db.blob(imageBlobKey(project.id, query.size));
  if (bytes === null) throw noImage();
  const etag = `"${project.id}-${image.version}-${query.size}"`;
  const headers = {
    etag,
    'cache-control':
      query.v === String(image.version)
        ? 'private, max-age=31536000, immutable'
        : 'private, no-cache',
  };
  if (etagMatches(request.headers.get('if-none-match'), etag))
    return new HttpResponse(null, { status: 304, headers });
  return new HttpResponse(bytes, {
    headers: {
      ...headers,
      'content-type': image[query.size].contentType,
      'content-disposition': 'inline',
      'x-content-type-options': 'nosniff',
    },
  });
}

const getProjectImage = (ctx: HandlerContext) =>
  http.get(PATH, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'projects:read');
      return imageResponse(ctx, request, project, imageQuery(request));
    }),
  );

const putProjectImage = (ctx: HandlerContext) =>
  http.put(PATH, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'projects:image');
      const file = (await readForm(request)).get('file');
      if (!(file instanceof Blob)) throw missingFile();
      return HttpResponse.json(projectImageOf(await storeProjectImage(ctx, project, file)));
    }),
  );

const patchProjectImage = (ctx: HandlerContext) =>
  http.patch(PATH, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'projects:image');
      const focal = await readBody(request, ProjectImageFocalSchema);
      return HttpResponse.json(projectImageOf(await refocusProjectImage(ctx, project, focal)));
    }),
  );

const deleteProjectImage = (ctx: HandlerContext) =>
  http.delete(PATH, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'projects:image');
      await removeProjectImage(ctx, project);
      return new HttpResponse(null, { status: 204 });
    }),
  );

export function projectImageHandlers(ctx: HandlerContext) {
  return [
    getProjectImage(ctx),
    putProjectImage(ctx),
    patchProjectImage(ctx),
    deleteProjectImage(ctx),
  ];
}
