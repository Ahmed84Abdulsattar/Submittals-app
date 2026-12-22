import {
  MAX_PROJECT_IMAGE_BYTES,
  ProjectImageFocalSchema,
  ProjectImageQuerySchema,
  type ProjectImage,
  type ProjectImageFocal,
  type ProjectImageQuery,
} from '@innovo/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Auth, RequirePermission, UploadGate, UploadTooLarge, ZodBody, ZodQuery, type RequestAuth } from '../../../common';
import { GetProjectImage } from '../application/get-project-image';
import { RemoveProjectImage, SetProjectImage, SetProjectImageFocus } from '../application/project-image-use-cases';
import { ProjectImageTooLargeError } from '../domain';

/** The part of a multer file the controller reads (in memory: no destination is set). */
interface MulterFile {
  readonly buffer: Buffer;
}

const imageQuery = new ZodQuery<ProjectImageQuery>((params) =>
  ProjectImageQuerySchema.safeParse(Object.fromEntries(params)),
);

/** One file part, at most one byte above the limit so the use case can name the rule; bigger bodies stop in multer. */
const singlePhoto = FileInterceptor('file', { limits: { fileSize: MAX_PROJECT_IMAGE_BYTES + 1, files: 1, fields: 0 }, defParamCharset: 'utf8' });

/** `/api/projects/:projectId/image` (D43). Thin: validate, call the use case, map to HTTP. */
@Controller('projects/:projectId/image')
// Multer stops a body far above the limit itself: the same answer as the use case's own size check.
@UploadTooLarge(() => new ProjectImageTooLargeError(MAX_PROJECT_IMAGE_BYTES))
export class ProjectImageController {
  constructor(
    @Inject(GetProjectImage) private readonly getImage: GetProjectImage,
    @Inject(SetProjectImage) private readonly setImage: SetProjectImage,
    @Inject(SetProjectImageFocus) private readonly setFocus: SetProjectImageFocus,
    @Inject(RemoveProjectImage) private readonly removeImage: RemoveProjectImage,
  ) {}

  @Get()
  @RequirePermission('projects:read')
  async image(
    @Param('projectId') projectId: string,
    @Query(imageQuery) query: ProjectImageQuery,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile | undefined> {
    const reply = await this.getImage.execute(projectId, { ...query, ifNoneMatch });
    response.set({ ETag: reply.etag, 'Cache-Control': reply.cacheControl, 'X-Content-Type-Options': 'nosniff' });
    if (reply.kind === 'not-modified') {
      response.status(304);
      return undefined;
    }
    response.set({
      'Content-Type': reply.contentType,
      'Content-Length': String(reply.bytes.byteLength),
      'Content-Disposition': 'inline',
    });
    return new StreamableFile(reply.bytes);
  }

  @Put()
  @RequirePermission('projects:image')
  @UseInterceptors(UploadGate(), singlePhoto)
  upload(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @UploadedFile() file: MulterFile | undefined,
  ): Promise<ProjectImage> {
    return this.setImage.execute({ projectId, actorId: auth.user.id, bytes: file?.buffer });
  }

  @Patch()
  @RequirePermission('projects:image')
  focus(
    @Param('projectId') projectId: string,
    @Body(new ZodBody(ProjectImageFocalSchema)) body: ProjectImageFocal,
  ): Promise<ProjectImage> {
    return this.setFocus.execute(projectId, body);
  }

  @Delete()
  @HttpCode(204)
  @RequirePermission('projects:image')
  remove(@Auth() auth: RequestAuth, @Param('projectId') projectId: string): Promise<void> {
    return this.removeImage.execute(projectId, auth.user.id);
  }
}
