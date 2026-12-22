import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database';
import type { UploadNoteWriter } from '../application/ports';

/**
 * Writes the note of a kept upload into `upload_notes`, the table of the importing module (a listed cross-module
 * write, ADR-0032): the manual upload store lives here, the nightly sweep that reads the notes lives in importing.
 * Through the scoped client, not the caller's transaction: the note must stay when the import that follows rolls back,
 * or nothing would ever find the stored copy.
 */
@Injectable()
export class PrismaUploadNotes implements UploadNoteWriter {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async set(key: string, value: string): Promise<void> {
    await this.prisma.client.$executeRaw`
      INSERT INTO upload_notes (key, value, updated_at) VALUES (${key}, ${value}, now())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  }
}
