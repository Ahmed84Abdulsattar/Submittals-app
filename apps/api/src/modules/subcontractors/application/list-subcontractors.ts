import { subcontractorIdentities, subcontractorKey } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { aliasOf } from './merge-use-cases';
import { SUBCONTRACTOR_MERGES, type SubcontractorMergeRepository } from './ports';

/** Where the subcontractor names of a project's logs come from (rows of the project, as typed in the Excel). */
export interface SubcontractorSource {
  /** Distinct non-blank names of the live (not removed, not retired) rows, as stored. */
  distinctNames(projectId: string): Promise<readonly string[]>;
}

export const SUBCONTRACTOR_SOURCE = Symbol('SUBCONTRACTOR_SOURCE');

const NONE = subcontractorKey(null);

/**
 * The subcontractor names that appear in a project's logs: the filter values of the register and the KPIs. Names with the
 * same `subcontractorKey` (case, spaces and punctuation ignored, D42) are one subcontractor, shown as first seen; names an
 * admin merged are one too, under the chosen name (ADR-0015 A2).
 */
@Injectable()
export class ListSubcontractors {
  constructor(
    @Inject(SUBCONTRACTOR_SOURCE) private readonly source: SubcontractorSource,
    @Inject(SUBCONTRACTOR_MERGES) private readonly merges: Pick<SubcontractorMergeRepository, 'list'>,
  ) {}

  async execute(projectId: string): Promise<string[]> {
    const identify = subcontractorIdentities((await this.merges.list()).map(aliasOf));
    const seen = new Map<string, string>();
    for (const raw of await this.source.distinctNames(projectId)) {
      const name = raw.replace(/\s+/g, ' ').trim();
      const { key, mergedName } = identify(name);
      if (key !== NONE && !seen.has(key)) seen.set(key, mergedName ?? name);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }
}
