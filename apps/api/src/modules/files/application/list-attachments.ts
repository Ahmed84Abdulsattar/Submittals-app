import type { AttachmentList } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { AttachmentTargetNotFoundError } from '../domain/errors';
import { ATTACHMENT_REPOSITORY, type AttachmentRepository } from './ports';
import { toAttachment } from './presenter';

@Injectable()
export class ListAttachments {
  constructor(@Inject(ATTACHMENT_REPOSITORY) private readonly attachments: AttachmentRepository) {}

  async execute(projectId: string, submittalId: string): Promise<AttachmentList> {
    if (!(await this.attachments.submittalExists(projectId, submittalId)))
      throw new AttachmentTargetNotFoundError(submittalId);
    const records = await this.attachments.list(projectId, submittalId);
    return { items: records.map(toAttachment) };
  }
}
