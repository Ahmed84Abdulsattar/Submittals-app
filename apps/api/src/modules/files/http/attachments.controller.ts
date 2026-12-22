import { MAX_ATTACHMENT_BYTES, type Attachment, type AttachmentList } from '@innovo/contracts';
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Auth, RequirePermission, UploadGate, callerOf, type RequestAuth } from '../../../common';
import { DeleteAttachment } from '../application/delete-attachment';
import { DownloadAttachment } from '../application/download-attachment';
import { ListAttachments } from '../application/list-attachments';
import type { Actor } from '../application/ports';
import { UploadAttachment, type UploadedFile as Upload } from '../application/upload-attachment';
import { contentDisposition } from '../../../platform/file-name';

/** The part of a multer file the controller reads (multer keeps uploads in memory when no destination is set). */
interface MulterFile {
  readonly originalname: string;
  readonly mimetype: string;
  readonly buffer: Buffer;
}

/**
 * Multipart limits: one `file` part and no text fields beyond a couple of tiny ones. Too many
 * parts / fields / files or a long field is a 400 (VALIDATION_FAILED naming the multer limit), a big file a 413.
 */
const UPLOAD_LIMITS = {
  fileSize: MAX_ATTACHMENT_BYTES + 1,
  files: 1,
  fields: 2,
  fieldSize: 1024,
  fieldNameSize: 50,
  parts: 3,
} as const;

const toUpload = (file: MulterFile | undefined): Upload | undefined =>
  file === undefined
    ? undefined
    : { originalName: file.originalname, declaredType: file.mimetype, bytes: file.buffer };

const actorOf = (auth: RequestAuth): Actor => {
  const { userId, isAdmin, permissions } = callerOf(auth);
  return { userId, isAdmin, canCorrect: permissions.has('submittal:correct') };
};

/** `/api/projects/:projectId/submittals/:submittalId/attachments`: thin; the rules live in the use cases. */
@Controller('projects/:projectId/submittals/:submittalId/attachments')
export class AttachmentsController {
  constructor(
    @Inject(ListAttachments) private readonly list: ListAttachments,
    @Inject(UploadAttachment) private readonly upload: UploadAttachment,
    @Inject(DownloadAttachment) private readonly download: DownloadAttachment,
    @Inject(DeleteAttachment) private readonly remove: DeleteAttachment,
  ) {}

  @Get()
  @RequirePermission('attachments:read')
  listAttachments(
    @Param('projectId') projectId: string,
    @Param('submittalId') submittalId: string,
  ): Promise<AttachmentList> {
    return this.list.execute(projectId, submittalId);
  }

  @Post()
  @RequirePermission('attachments:write')
  @UseInterceptors(
    // First: a slot of the process upload gate before multer buffers the file (503 SERVICE_BUSY when all are taken).
    UploadGate(),
    // defParamCharset: browsers send the file name as raw UTF-8, multer's default is latin1 (penetration test F4).
    FileInterceptor('file', { limits: UPLOAD_LIMITS, defParamCharset: 'utf8' }),
  )
  uploadAttachment(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('submittalId') submittalId: string,
    @UploadedFile() file: MulterFile | undefined,
  ): Promise<Attachment> {
    return this.upload.execute({
      projectId,
      submittalId,
      uploadedById: auth.user.id,
      file: toUpload(file),
    });
  }

  @Get(':attachmentId')
  @RequirePermission('attachments:read')
  async downloadAttachment(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('submittalId') submittalId: string,
    @Param('attachmentId') attachmentId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.download.execute(auth.user.id, projectId, submittalId, attachmentId);
    response.set({
      'Content-Type': file.contentType,
      'Content-Disposition': contentDisposition(file.fileName),
      'Content-Length': String(file.bytes.byteLength),
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(file.bytes);
  }

  @Delete(':attachmentId')
  @HttpCode(204)
  @RequirePermission('attachments:write')
  async deleteAttachment(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('submittalId') submittalId: string,
    @Param('attachmentId') attachmentId: string,
  ): Promise<void> {
    await this.remove.execute(actorOf(auth), projectId, submittalId, attachmentId);
  }
}
