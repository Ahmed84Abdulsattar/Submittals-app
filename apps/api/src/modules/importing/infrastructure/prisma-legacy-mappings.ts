import { Inject, Injectable } from '@nestjs/common';
import type { LogType } from '@innovo/domain';
import { customProfileId, type LegacyMapping } from '@innovo/importer';
import { TransactionRunner } from '../../../database';
import type { LegacyMappings } from '../application/ports';
import { plainJson } from '../../../platform/json';

const isMapping = (value: unknown): value is LegacyMapping =>
  typeof value === 'object' && value !== null && 'sheet' in value && 'headerRow' in value && 'columns' in value && 'logType' in value;

/** The saved legacy column mapping of a project + log type: one `mapping_profiles` row (kind LEGACY), data not code. */
@Injectable()
export class PrismaLegacyMappings implements LegacyMappings {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async find(projectCode: string, logType: LogType): Promise<LegacyMapping | null> {
    if (logType === 'AB') return null; // no old-format As Built log, so never a saved mapping (D41)
    const row = await this.tx.current().mappingProfile.findUnique({ where: { code: customProfileId(projectCode, logType) } });
    const mapping = (row?.definition as { mapping?: unknown } | null | undefined)?.mapping;
    return row?.active === true && isMapping(mapping) ? mapping : null;
  }

  async listFor(projectCode: string): Promise<{ mapping: LegacyMapping; savedAt: string }[]> {
    const rows = await this.tx.current().mappingProfile.findMany({ where: { kind: 'LEGACY', projectCode, active: true, code: { startsWith: 'legacy-custom-' } }, orderBy: { code: 'asc' } });
    return rows.flatMap((row) => {
      const mapping = (row.definition as { mapping?: unknown } | null)?.mapping;
      return isMapping(mapping) ? [{ mapping, savedAt: row.updatedAt.toISOString() }] : [];
    });
  }

  async save(projectCode: string, mapping: LegacyMapping, userId: string | null): Promise<{ profileId: string; version: number }> {
    const code = customProfileId(projectCode, mapping.logType);
    const definition = plainJson({ mapping });
    const row = await this.tx.current().mappingProfile.upsert({
      where: { code },
      create: { code, kind: 'LEGACY', name: `${projectCode} ${mapping.logType} legacy mapping`, logType: mapping.logType, projectCode, definition, createdBy: userId },
      update: { definition, active: true, version: { increment: 1 } },
    });
    return { profileId: code, version: row.version };
  }
}
